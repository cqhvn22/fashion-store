"""Real retrieval + live prices in fashionlab only. Requires the Ollama embedding model."""
import secrets
import time
from lab_test import api, sql, docker

if not __debug__:
    raise RuntimeError("Assertions required")


def eventually(predicate):
    for _ in range(90):
        if predicate():
            return
        time.sleep(2)
    raise RuntimeError("Auto-index timeout")


def retrieve(phrase, doc_id):
    # Invoke the production retriever inside the isolated lab container.
    return docker("exec","fashionlab-ai-service-1","python","-c",
                  "from app.services.knowledge import retrieve; import sys;"
                  "print(any(str(r.get('document_id') or r.get('id'))==sys.argv[2] "
                  "for r in retrieve(sys.argv[1])))", phrase, doc_id) == "True"


def run():
    suffix=secrets.token_hex(6)
    email=f"rag-{suffix}@example.invalid"
    password=secrets.token_hex(16)
    sql('auth',f"""CREATE EXTENSION IF NOT EXISTS pgcrypto;
        INSERT INTO users(id,email,password_hash,full_name,role)
        VALUES(gen_random_uuid(),'{email}',crypt('{password}',gen_salt('bf',8)),'QA RAG','ADMIN');""")
    token=api('/auth/login',data={'email':email,'password':password})['accessToken']
    doc=None
    product=None
    try:
        status=api('/admin/ai/index-status', token)
        print('Catalog vectors',status.get('product_vectors'), 'Knowledge vectors',status.get('knowledge_vectors'))
        phrase="Giao hàng thử nghiệm "+suffix
        body=dict(title=phrase,content=phrase+" phí 31000 đồng.")
        doc=api('/admin/knowledge',token,body)['id']
        path='/admin/knowledge/'+doc
        def indexed():
            current=api(path,token)
            return current['status']=='INDEXED' and current['chunkCount']>0
        eventually(indexed)
        assert retrieve(phrase,doc)
        body['content']=phrase+' phí 32000 đồng.'
        api(path,token,body,'PUT')
        eventually(indexed)
        assert '32000' in sql('ai',f"SELECT content FROM knowledge_chunks WHERE document_id='{doc}'")
        api(path+'/active',token,{'isActive':False},'PATCH')
        assert not retrieve(phrase,doc)
        api(path,token,method='DELETE')
        assert not retrieve(phrase,doc)
        doc=None
        print('Knowledge add/edit/hide/delete OK')
        rule='hello'+suffix
        doc=api('/admin/knowledge',token,dict(title='Nếu user nói '+rule,content='Trả lời là "Xin chào QA"'))['id']
        eventually(lambda: api('/admin/knowledge/'+doc,token)['status']=='INDEXED')
        response=api('/chat',data={'message':rule})
        assert response['answerOrigin']=='MODEL' and 'Xin chào QA' in response['content']
        print('Model with admin guidance OK')
        category=sql('catalog',"SELECT category_id FROM products WHERE slug='demo-cardigan-nu-kem'")
        slug='qa-polo-'+suffix
        variant=dict(sku=slug,color='Kem',size='M',stockQuantity=3,price=199000,isActive=True)
        body=dict(name='Áo Polo '+suffix,slug=slug,description='Polo cotton',brand='QA',
                  status='ACTIVE',categoryId=category,images=[dict(url='https://example.invalid/qa.jpg',isPrimary=True)],
                  variants=[variant])
        result=api('/admin/products',token,body)
        product=result['id']
        variant['id']=result['variants'][0]['id']
        def price():
            return sql('ai',f"SELECT price FROM product_documents WHERE source_id='{product}'")
        eventually(lambda: price()=='199000')
        variant.update(price=179000,stockQuantity=2)
        api('/admin/products/'+product,token,body,'PUT')
        live=docker('exec','fashionlab-ai-service-1','python','-c',
                    "from app.services.products import refresh_live_products;import sys;"
                    "v=refresh_live_products([dict(source='catalog',slug=sys.argv[1])],'Polo')[0];"
                    "print(v['price'],v['matched_variants'][0]['stockQuantity'])",slug)
        assert live=='179000 2',live
        eventually(lambda: price()=='179000')
        api('/admin/products/'+product,token,method='DELETE')
        eventually(lambda: not price())
        product=None
        print('Catalog add, live price/stock, reindex, delete OK')
    finally:
        if doc:
            api('/admin/knowledge/'+doc,token,method='DELETE')
        if product:
            api('/admin/products/'+product,token,method='DELETE')
        sql("auth",f"UPDATE users SET status='LOCKED' WHERE email='{email}'")


if __name__=='__main__':
    run()
