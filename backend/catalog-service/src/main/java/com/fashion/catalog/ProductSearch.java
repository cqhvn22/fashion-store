package com.fashion.catalog;

final class ProductSearch {
    static final String MATCHES = """
             CROSS JOIN (SELECT catalog_search_fold(?) AS phrase) search_query
             CROSS JOIN LATERAL (
                 SELECT catalog_search_fold(p.name) AS title,
                        catalog_search_fold(concat_ws(' ', p.name, p.slug, p.brand, c.name, (
                            SELECT string_agg(concat_ws(' ', v.sku, v.color, v.size), ' ')
                            FROM product_variants v WHERE v.product_id=p.id AND v.is_active
                        ))) AS keywords
             ) search_text
             CROSS JOIN LATERAL (
                 SELECT CASE
                     WHEN search_query.phrase='' THEN 0
                     WHEN search_text.title=search_query.phrase OR EXISTS (
                         SELECT 1 FROM product_variants v WHERE v.product_id=p.id AND v.is_active
                             AND catalog_search_fold(v.sku)=search_query.phrase
                     ) THEN 5
                     WHEN strpos(' ' || search_text.title, ' ' || search_query.phrase)>0 THEN 4
                     WHEN hits.in_title THEN 3
                     WHEN hits.in_keywords THEN 2
                     WHEN hits.with_typos THEN 1
                     ELSE 0
                 END AS score
                 FROM (
                     SELECT bool_and(strpos(' ' || search_text.title, ' ' || token)>0) AS in_title,
                            bool_and(strpos(' ' || search_text.keywords, ' ' || token)>0) AS in_keywords,
                            bool_and(strpos(' ' || search_text.keywords, ' ' || token)>0
                                OR (token ~ '^[a-z]{5,}$' AND word_similarity(token, search_text.title)>=0.6)) AS with_typos
                     FROM unnest(string_to_array(search_query.phrase, ' ')) AS tokens(token)
                 ) hits
             ) relevance
            """;

    static final String ORDER = "relevance.score DESC, p.created_at DESC, p.id";

    private ProductSearch() {}
}
