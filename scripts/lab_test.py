"""Isolated COD integration tests. All endpoints and containers belong to fashionlab."""
import json, secrets, subprocess, time, uuid, sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = "http://127.0.0.1:18080/api/v1"
address = dict(recipientName="QA Test", phone="0900000000", province="Thành phố Hà Nội",
               district="", ward="Phường Cầu Giấy", detail="12 Minh Hoa")


def docker(*args, stdin=None):
    return subprocess.run(["docker", *args], input=stdin, capture_output=True,
                          encoding="utf8", check=True, timeout=90).stdout.strip()


def sql(db, statement):
    return docker("exec", "-i", "fashionlab-postgres-1", "psql", "-v", "ON_ERROR_STOP=1",
                  "-U", "fashion", "-d", "fashion_"+db, "-qAt", stdin=statement)


def api(path, token="", data=None, method=None, key=None, allowed=()):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer "+token
    if key:
        headers["Idempotency-Key"] = key
    try:
        with urlopen(Request(BASE+path, json.dumps(data).encode() if data is not None else None,
                             headers, method=method), timeout=30) as response:
            return json.load(response)["data"]
    except HTTPError as err:
        if err.code in allowed:
            return err.code
        raise RuntimeError((path,err.code,err.read()[:250])) from err


def users(n):
    prefix, password = secrets.token_hex(6), secrets.token_hex(16)
    sql("auth", f"""CREATE EXTENSION IF NOT EXISTS pgcrypto;
        INSERT INTO users(id,email,password_hash,full_name)
        SELECT gen_random_uuid(),'{prefix}.'||i||'@example.invalid',crypt('{password}',gen_salt('bf',6)),'Lab QA'
        FROM generate_series(1,{n}) i;""")
    return [api('/auth/login',data=dict(email=f'{prefix}.{i}@example.invalid',password=password))['accessToken']
            for i in range(1,n+1)]


def fixture():
    product = next(p for p in api('/products?limit=50')['content'] if p['slug']=='demo-cardigan-nu-kem')
    variant = next(v for v in product['variants'] if v['sku']=='DEMO_CARDIGAN_NU_KEM-DEN-L')
    return dict(productId=product['id'], variantId=variant['id'], quantity=1, selected=True)


def stock(item):
    return int(sql("catalog",f"SELECT stock_quantity-reserved_quantity FROM product_variants WHERE id='{item['variantId']}';"))


def wait_for(check):
    for _ in range(60):
        try:
            result = check()
        except RuntimeError as exc:
            if "502" not in str(exc) and "503" not in str(exc):
                raise
            result = None
        if result:
            return result
        time.sleep(1)
    raise RuntimeError("Timeout waiting for notification")


def test():
    item=fixture()
    before=stock(item)
    assert 1 <= before <= 12, before
    tokens=users(before+2)
    t=tokens[0]
    assert api('/admin/orders',t,allowed=(403,))==403
    print('USER -> ADMIN 403')
    body=dict(items=[dict(variantId=item['variantId'],quantity=1)],shippingAddress=address,paymentMethod='COD')
    key=str(uuid.uuid4())
    order=api('/orders',t,body,key=key)
    oid=order['id']
    assert order['status']=='CONFIRMED' and api('/orders',t,body,key=key)['id']==oid
    assert stock(item)==before-1
    print("COD + replay + gRPC commit OK",oid)
    def notifications():
        return [n for n in api('/notifications',t) if n['orderId']==oid]
    note=wait_for(notifications)[0]
    api('/notifications/'+note['id']+'/read',t,method='PATCH')
    assert notifications()[0]['readAt']
    payload=sql('order',f"SELECT payload || jsonb_build_object('eventId',id) FROM outbox_events WHERE aggregate_id='{oid}' AND event_type='fashion.order.created.v1';")
    assert payload
    docker('exec','-i','fashionlab-kafka-1','/opt/kafka/bin/kafka-console-producer.sh',
           '--bootstrap-server','kafka:9092','--topic','fashion.order.created.v1',stdin=payload+'\n')
    time.sleep(3)
    assert len(notifications())==1
    assert sql("notification",f"SELECT count(*) FROM notifications WHERE event_id='{json.loads(payload)['eventId']}' AND order_id='{oid}'")== "1"
    api('/orders/'+oid+'/cancel',t,method='PATCH')
    assert stock(item)==before
    print('Kafka replay, read, cancel + release OK')
    def buy(token):
        return api('/orders',token,body,key=str(uuid.uuid4()),allowed=(409,400,422))
    with ThreadPoolExecutor(len(tokens)) as pool:
        results=list(pool.map(buy,tokens))
    accepted=[(u,r) for u,r in zip(tokens,results) if isinstance(r,dict)]
    remaining=stock(item)
    for token,r in accepted:
        api('/orders/'+r['id']+'/cancel',token,method='PATCH')
    assert len(accepted)==before and remaining==0 and stock(item)==before, (len(accepted),remaining)
    print('Concurrent buyers',len(tokens),'committed',len(accepted),'remaining',remaining)
    services=['fashionlab-ai-service-1','fashionlab-notification-service-1']
    try:
        docker('stop',*services)
        assert api('/products?limit=1')['content']
        offline=buy(t)
        assert offline['status']=='CONFIRMED'
        oid=offline['id']
        api('/orders/'+oid+'/cancel',t,method='PATCH')
    finally:
        docker('start',*services)
    wait_for(notifications)
    assert stock(item)==before
    print('AI + Notification outage, Kafka recovery OK')


if __name__=='__main__':
    if sys.flags.optimize:
        raise RuntimeError('Run with assertions enabled')
    if 'postman' in sys.argv:
        account = secrets.token_hex(6)+'@example.invalid'
        password = secrets.token_hex(18)
        sql("auth", f"""CREATE EXTENSION IF NOT EXISTS pgcrypto;
            INSERT INTO users(id,email,password_hash,full_name)
            VALUES (gen_random_uuid(),'{account}',crypt('{password}',gen_salt('bf',8)),'Postman Test');""")
        env = json.loads(Path('docs/api/FashionHub.postman_environment.json').read_text(encoding='utf8'))
        values = dict(email=account,password=password,**fixture())
        for field in env['values']:
            if field['key'] in values:
                field['value'] = values[field['key']]
        Path('.ops/Lab.postman_environment.json').write_text(json.dumps(env),encoding='utf8')
    elif 'load' in sys.argv:
        item=fixture()
        item['variantId']=sql('catalog',f"""INSERT INTO product_variants(id,product_id,sku,color,size,price,stock_quantity)
        VALUES(gen_random_uuid(),'{item["productId"]}','LOAD-COD','Test','QA',199000,100)
        ON CONFLICT(sku) DO NOTHING;
        SELECT id FROM product_variants WHERE sku='LOAD-COD';""")
        Path('.ops/load.json').write_text(json.dumps(dict(tokens=users(50),item=item,address=address)))
    elif 'stock' in sys.argv:
        print(stock(json.loads(Path('.ops/load.json').read_text())['item']))
    else:
        test()
