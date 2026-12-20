\set ON_ERROR_STOP on
BEGIN;
INSERT INTO categories(id, name, slug, is_active) VALUES
(md5('defense-polo')::uuid,'Bộ sưu tập demo','defense-polo',true)
ON CONFLICT DO NOTHING;
INSERT INTO products(id, category_id, slug, name, description, status, original_price)
VALUES (md5('defense-polo-item')::uuid,md5('defense-polo')::uuid,'demo-polo-3370','Áo Polo Demo 3370','Mẫu kiểm thử tồn kho','ACTIVE',219000)
ON CONFLICT DO NOTHING;
INSERT INTO product_images(id,product_id,url,is_primary)
VALUES (md5('defense-photo')::uuid,md5('defense-polo-item')::uuid,'/images/products/ao-polo-regular-l.3.3370-p37938311_1.jpg',true)
ON CONFLICT DO NOTHING;
INSERT INTO product_variants(id,product_id,sku,color,size,price,stock_quantity)
SELECT md5('defense-'||s)::uuid,md5('defense-polo-item')::uuid,'FH-DEMO-3370-'||s,'Trắng',s,199000,q
FROM (VALUES ('M',3),('L',8),('XL',0)) AS choices(s,q)
ON CONFLICT DO NOTHING;
COMMIT;
