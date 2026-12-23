CREATE TABLE storefront_theme (
    singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    settings jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
