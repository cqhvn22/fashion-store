CREATE TABLE promotion_campaigns (
    id UUID PRIMARY KEY,
    target_type VARCHAR(10) NOT NULL CHECK (target_type IN ('ALL', 'CATEGORY', 'PRODUCT')),
    category_ids UUID[] NOT NULL DEFAULT '{}',
    excluded_product_ids UUID[] NOT NULL DEFAULT '{}'
);

ALTER TABLE product_promotions ADD COLUMN campaign_id UUID REFERENCES promotion_campaigns(id) ON DELETE CASCADE;

-- Older campaigns stored only the resulting products. Preserve that exact selection.
WITH legacy AS (
    SELECT (min(id::text) OVER (
        PARTITION BY name, discount_type, discount_value, starts_at, ends_at, is_enabled
    ))::uuid AS campaign_id
    FROM product_promotions
)
INSERT INTO promotion_campaigns (id, target_type)
SELECT DISTINCT campaign_id, 'PRODUCT' FROM legacy;

WITH legacy AS (
    SELECT id, (min(id::text) OVER (
        PARTITION BY name, discount_type, discount_value, starts_at, ends_at, is_enabled
    ))::uuid AS campaign_id
    FROM product_promotions
)
UPDATE product_promotions p SET campaign_id = legacy.campaign_id
FROM legacy WHERE legacy.id = p.id;

ALTER TABLE product_promotions ALTER COLUMN campaign_id SET NOT NULL;
CREATE INDEX ix_product_promotions_campaign ON product_promotions (campaign_id);
