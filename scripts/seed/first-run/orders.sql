BEGIN;
\ir guard.sql
CREATE TEMP TABLE lines(n int,order_id uuid,item_id uuid,user_id uuid,checkout_id uuid,product_id uuid,
 name text,variant_id uuid,sku text,image_url text,size text,color text,price bigint,status text,placed timestamptz);
\copy lines FROM '/tmp/lines.csv' CSV
INSERT INTO orders(id,order_code,user_id,checkout_id,idempotency_key,status,payment_method,payment_status,
 shipping_address,subtotal,shipping_fee,total_amount,created_at,updated_at)
SELECT order_id,'FH-DEMO-'||lpad(n::text,3,'0'),user_id,checkout_id,checkout_id::text,status,'COD',
 CASE WHEN n<=96 THEN 'PAID' WHEN status='CANCELLED' THEN 'CANCELLED' ELSE 'UNPAID' END,
 jsonb_build_object('recipientName','Khách hàng mẫu '||(1+(n-1)%20),'phone','0900000000',
 'province','Thành phố Hà Nội','ward','Phường Cầu Giấy','detail','Số 12, đường Minh Họa'),
 price,fee,price+fee,placed,placed+interval '1 hour'
FROM (SELECT *,CASE WHEN price>=499000 THEN 0 ELSE 30000 END fee FROM lines) l;

INSERT INTO order_items(id,order_id,product_id,variant_id,product_name,sku,image_url,size,color,unit_price,quantity,line_total)
SELECT item_id,order_id,product_id,variant_id,name,sku,image_url,size,color,price,1,price FROM lines;
INSERT INTO order_status_history(id,order_id,status,actor_role,changed_at)
SELECT gen_random_uuid(),order_id,s,'SYSTEM',placed+(step-1)*interval '15 minutes'
FROM lines CROSS JOIN LATERAL unnest(CASE WHEN status='CANCELLED' THEN ARRAY['CONFIRMED','CANCELLED']
 ELSE (ARRAY['CONFIRMED','PROCESSING','SHIPPING','DELIVERED'])[1:array_position(ARRAY['CONFIRMED','PROCESSING','SHIPPING','DELIVERED'],status)] END)
 WITH ORDINALITY h(s,step);
INSERT INTO payment_status_history(id,order_id,previous_status,status,reason,changed_at)
SELECT gen_random_uuid(),id,'UNPAID',payment_status,'DEMO',updated_at FROM orders
WHERE id IN (SELECT order_id FROM lines) AND payment_status<>'UNPAID';
INSERT INTO loyalty_points(order_id,user_id,eligible_amount,points,earned_at)
SELECT o.id,o.user_id,o.subtotal,o.subtotal/s.vnd_per_point,o.updated_at
FROM orders o CROSS JOIN loyalty_settings s WHERE o.id IN (SELECT order_id FROM lines)
AND o.status='DELIVERED' AND o.payment_status='PAID';
INSERT INTO carts(id,user_id) VALUES (md5('demo-cart')::uuid,md5('demo-user-1')::uuid);
INSERT INTO cart_items(id,cart_id,product_id,variant_id,quantity,selected)
SELECT gen_random_uuid(),md5('demo-cart')::uuid,product_id,variant_id,1,n=1 FROM lines WHERE n<=2;
COMMIT;
