-- NULL uses the original automatic menu. An empty array hides all category links.
CREATE TABLE header_menu_settings (
    id BOOLEAN PRIMARY KEY CHECK (id),
    category_ids UUID[]
);

INSERT INTO header_menu_settings (id) VALUES (true);
