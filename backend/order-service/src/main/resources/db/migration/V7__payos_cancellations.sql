ALTER TABLE orders DROP CONSTRAINT orders_payment_status_check,
    ADD CONSTRAINT orders_payment_status_check CHECK (
        payment_status IN ('UNPAID','PENDING','PAID','FAILED','CANCELLED','EXPIRED')
        OR (payment_status='REFUNDED' AND payment_method='PAYOS' AND status='CANCELLED'));
ALTER TABLE payment_status_history DROP CONSTRAINT payment_status_history_status_check,
    ADD CONSTRAINT payment_status_history_status_check CHECK (
        status IN ('UNPAID','PENDING','PAID','FAILED','CANCELLED','EXPIRED','REFUNDED'));

CREATE TABLE order_cancellations (
    id uuid PRIMARY KEY,
    order_id uuid NOT NULL REFERENCES orders(id),
    status varchar(10) NOT NULL CHECK (status IN ('REQUESTED','APPROVED','REJECTED','REFUNDED')),
    bank varchar(100),
    account_number varchar(30),
    holder varchar(120),
    requested_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by uuid,
    reviewed_at timestamptz,
    rejection_reason varchar(300),
    stock_released_at timestamptz,
    refund_reference varchar(100),
    refunded_at timestamptz,
    CHECK (status NOT IN ('REQUESTED','APPROVED') OR
           (bank IS NOT NULL AND account_number IS NOT NULL AND holder IS NOT NULL)),
    CHECK (status <> 'REFUNDED' OR (refund_reference IS NOT NULL AND refunded_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_active_cancellation ON order_cancellations(order_id) WHERE status <> 'REJECTED';
CREATE INDEX cancellation_history ON order_cancellations(order_id,requested_at DESC);
CREATE INDEX cancellation_release ON order_cancellations(reviewed_at)
    WHERE status IN ('APPROVED','REFUNDED') AND stock_released_at IS NULL;
