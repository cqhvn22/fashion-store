BEGIN;
\ir guard.sql
LOCK TABLE products, categories, home_banners IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT FROM products) OR EXISTS (SELECT FROM categories WHERE slug NOT LIKE 'bootstrap-%')
    THEN RAISE EXCEPTION 'Catalog contains business data. Refusing to seed.'; END IF;
END $$;
\set first_run true
\ir ../activate-atino-catalog.sql

-- Stable snapshot shared with Order even if a first startup is interrupted.
CREATE TABLE fashionhub_demo.lines AS
WITH candidates AS (
  SELECT p.id AS product_id,p.name,v.id AS variant_id,v.sku,v.image_url,v.size,v.color,v.price,
         row_number() OVER (PARTITION BY root.slug ORDER BY p.slug) AS pos,root.slug
  FROM products p JOIN categories c ON c.id=p.category_id JOIN categories root ON root.id=c.parent_id
  JOIN LATERAL (SELECT * FROM product_variants WHERE product_id=p.id AND is_active
                AND stock_quantity>=12 ORDER BY stock_quantity DESC,sku LIMIT 1) v ON true
  WHERE root.slug IN ('ao-nam','quan','ao-khoac','phu-kien') AND p.status='ACTIVE'
), pool AS (
  SELECT *, row_number() OVER (ORDER BY pos,slug) AS idx FROM candidates
  WHERE pos<=CASE WHEN slug IN ('ao-nam','quan') THEN 12 ELSE 3 END
)
SELECT n,md5('demo-order-'||n)::uuid AS order_id,md5('demo-item-'||n)::uuid AS item_id,
       md5('demo-user-'||(1+(n-1)%20))::uuid AS user_id, md5('demo-checkout-'||n)::uuid AS checkout_id,
       product_id,name,variant_id,sku,image_url,size,color,price,
       CASE WHEN n<=100 THEN 'DELIVERED' WHEN n<=106 THEN 'SHIPPING'
            WHEN n<=112 THEN 'PROCESSING' WHEN n<=116 THEN 'CONFIRMED' ELSE 'CANCELLED' END AS status,
       now()-interval '2 hours'-(n-1)*interval '4 hours' AS placed
FROM generate_series(1,120) n JOIN pool ON idx=1+(n-1)%30;
DO $$ BEGIN
  IF (SELECT count(*) FROM fashionhub_demo.lines)<>120 THEN RAISE EXCEPTION 'Incomplete demo catalog'; END IF;
END $$;

INSERT INTO inventory_reservations(id,checkout_id,variant_id,quantity,status,expires_at,created_at)
SELECT gen_random_uuid(),checkout_id,variant_id,1,'COMMITTED',placed+interval '15 min',placed
FROM fashionhub_demo.lines WHERE status<>'CANCELLED';
INSERT INTO inventory_movements(id,variant_id,delta,reason,reference_id,created_at)
SELECT gen_random_uuid(),variant_id,-1,'ORDER_COMMIT',checkout_id,placed
FROM fashionhub_demo.lines WHERE status<>'CANCELLED';
UPDATE product_variants v SET stock_quantity=stock_quantity-s.qty
FROM (SELECT variant_id,count(*) qty FROM fashionhub_demo.lines WHERE status<>'CANCELLED' GROUP BY 1) s
WHERE v.id=s.variant_id;

INSERT INTO product_reviews(id,order_id,order_item_id,user_id,product_id,variant_id,size,color,rating,content,created_at)
SELECT gen_random_uuid(),order_id,item_id,user_id,product_id,variant_id,size,color,4+(n/3)%2,
       (ARRAY['Màu giống ảnh, vừa vặn.','Đóng gói cẩn thận.','Chất liệu dễ chịu.','Kiểu dáng đẹp, dễ phối đồ.'])[1+(n/4)%4],
       placed+interval '90 min'
FROM fashionhub_demo.lines WHERE n<=96 AND (n%4 IN (2,3));
UPDATE products SET sold_count=0;
UPDATE products p SET sold_count=s.qty FROM
 (SELECT product_id,count(*) qty FROM fashionhub_demo.lines WHERE status<>'CANCELLED' GROUP BY 1) s
WHERE p.id=s.product_id;
UPDATE products p SET review_count=r.qty,rating_average=r.rating FROM
 (SELECT product_id,count(*) qty,avg(rating) rating FROM product_reviews GROUP BY 1) r
WHERE p.id=r.product_id;
-- The catalog scheduler may have cached an empty result before orders were available.
UPDATE weekly_rank_refresh SET refreshed_at=now() WHERE singleton;
DELETE FROM weekly_product_rank;
INSERT INTO weekly_product_rank(product_id,position)
SELECT product_id,row_number() OVER (ORDER BY count(DISTINCT user_id) DESC,count(*) DESC,max(placed) DESC,product_id)
FROM fashionhub_demo.lines WHERE n<=96 AND placed>=now()-interval '168 hours' GROUP BY product_id;

INSERT INTO wishlist_items(user_id,product_id)
SELECT user_id,product_id FROM fashionhub_demo.lines WHERE n=1
UNION SELECT md5('demo-user-1')::uuid,product_id FROM fashionhub_demo.lines WHERE n IN (2,3);

INSERT INTO promotion_campaigns(id,target_type) VALUES (md5('demo-promo')::uuid,'PRODUCT');
INSERT INTO product_promotions(id,campaign_id,product_id,name,discount_type,discount_value,starts_at,ends_at)
SELECT gen_random_uuid(),md5('demo-promo')::uuid,product_id,'Ưu đãi ra mắt','PERCENT',10,now(),now()+interval '30 days'
FROM fashionhub_demo.lines WHERE n<=5;
COMMIT;
