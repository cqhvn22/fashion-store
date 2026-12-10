ALTER TABLE pending_registrations
    ADD COLUMN delivery_id UUID,
    ADD COLUMN delivery_status VARCHAR(10) NOT NULL DEFAULT 'UNKNOWN'
        CHECK (delivery_status IN ('UNKNOWN', 'PENDING', 'ACCEPTED', 'FAILED'));
