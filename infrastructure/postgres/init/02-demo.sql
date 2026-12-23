-- Only the official PostgreSQL entrypoint runs this on a brand-new PGDATA.
\getenv enabled FASHIONHUB_DEMO
\if :enabled
\connect fashion_auth
CREATE SCHEMA fashionhub_demo;
\connect fashion_catalog
CREATE SCHEMA fashionhub_demo;
\connect fashion_order
CREATE SCHEMA fashionhub_demo;
\connect fashion_notification
CREATE SCHEMA fashionhub_demo;
\endif
