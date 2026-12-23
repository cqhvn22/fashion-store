BEGIN;
\ir guard.sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
\getenv customer_pass CUSTOMER_PASS
\getenv admin_pass ADMIN_PASS
INSERT INTO users(id,email,password_hash,full_name,role)
SELECT gen_random_uuid(),'admin@example.invalid',crypt(:'admin_pass',gen_salt('bf',10)),'Quản trị viên demo','ADMIN'
WHERE :'admin_pass' <> '' AND NOT EXISTS (SELECT FROM users WHERE role='ADMIN');

INSERT INTO users(id,email,password_hash,full_name)
SELECT md5('demo-user-'||i)::uuid,
       CASE WHEN i=1 THEN 'customer@example.invalid' ELSE 'customer'||i||'@example.invalid' END,
       crypt(CASE WHEN i=1 THEN :'customer_pass' ELSE gen_random_uuid()::text END,gen_salt('bf',10)),
       'Khách hàng mẫu '||i
FROM generate_series(1,20) i;

INSERT INTO addresses(id,user_id,recipient_name,phone,province,ward,detail,is_default)
SELECT gen_random_uuid(),md5('demo-user-1')::uuid,'Khách hàng mẫu 1','0900000000',
       'Thành phố Hà Nội','Phường Cầu Giấy','Số '||n||', đường Minh Họa',n=12
FROM (VALUES (12),(24)) t(n);
COMMIT;
