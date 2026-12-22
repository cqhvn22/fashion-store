CREATE TABLE weekly_product_rank (
    product_id uuid PRIMARY KEY,
    position bigint NOT NULL UNIQUE
);
CREATE TABLE weekly_rank_refresh (
    singleton boolean PRIMARY KEY CHECK (singleton),
    refreshed_at timestamptz
);
INSERT INTO weekly_rank_refresh(singleton) VALUES (true);
