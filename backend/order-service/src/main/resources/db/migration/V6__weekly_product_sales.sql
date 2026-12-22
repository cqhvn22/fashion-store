CREATE INDEX IF NOT EXISTS idx_completed_order_window ON orders(created_at, id)
    WHERE status='DELIVERED' AND payment_status='PAID';
CREATE INDEX IF NOT EXISTS idx_weekly_order_items ON order_items(order_id, product_id);
