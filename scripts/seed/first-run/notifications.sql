BEGIN;
\ir guard.sql
INSERT INTO processed_events(event_id,event_type) VALUES (md5('demo-event')::uuid,'ORDER_DELIVERED');
INSERT INTO notifications(id,event_id,recipient_user_id,order_id,channel,destination,subject,body,status,sent_at)
VALUES (gen_random_uuid(),md5('demo-event')::uuid,md5('demo-user-1')::uuid,md5('demo-order-1')::uuid,
 'IN_APP','customer@example.invalid','Đã giao hàng','Đơn FH-DEMO-001 đã giao thành công.','SENT',now());
COMMIT;
