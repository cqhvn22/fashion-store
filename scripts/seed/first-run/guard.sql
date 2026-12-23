-- Run inside a transaction. A rollback also rolls back the completion marker.
SELECT pg_advisory_xact_lock(4201701);
SELECT to_regnamespace('fashionhub_demo') IS NOT NULL
   AND to_regclass('fashionhub_demo.completed') IS NULL AS pending \gset
\if :pending
CREATE TABLE fashionhub_demo.completed AS SELECT now() AS completed_at;
\else
ROLLBACK;
\quit
\endif
