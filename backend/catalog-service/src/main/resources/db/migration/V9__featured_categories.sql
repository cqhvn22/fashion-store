CREATE TABLE featured_category_settings (
    id BOOLEAN PRIMARY KEY CHECK (id),
    category_ids UUID[] NOT NULL DEFAULT '{}'
);

INSERT INTO featured_category_settings (id) VALUES (true);
