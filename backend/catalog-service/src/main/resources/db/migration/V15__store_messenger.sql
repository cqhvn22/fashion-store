CREATE TABLE storefront_messenger (
    singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    enabled boolean NOT NULL DEFAULT false,
    page varchar(100) NOT NULL DEFAULT '',
    CHECK (NOT enabled OR page <> '')
);
