CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE FUNCTION catalog_search_fold(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT trim(regexp_replace(
        ' ' || regexp_replace(
            translate(regexp_replace(normalize(lower(value), NFD), U&'[\0300-\036F]', '', 'g'), 'đ', 'd'),
            '[^a-z0-9]+', ' ', 'g'
        ) || ' ',
        ' (ao thun|t shirt) ', ' ao phong ', 'g'
    ));
$$;
