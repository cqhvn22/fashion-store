package com.fashion.order;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import javax.sql.DataSource;
import org.eclipse.microprofile.config.inject.ConfigProperty;

@Path("/api/v1/internal/weekly-products")
public class WeeklyProductResource {
    @Inject DataSource database;
    @ConfigProperty(name = "internal.api.key") String internalKey;

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    public Map<String, Object> ranking(@HeaderParam("X-Internal-Key") String key) {
        Api.require(key != null && MessageDigest.isEqual(key.getBytes(StandardCharsets.UTF_8),
                internalKey.getBytes(StandardCharsets.UTF_8)), 403, "FORBIDDEN", "Không có quyền truy cập");
        return Api.ok(Sql.list(database, """
                SELECT i.product_id AS id
                FROM orders o JOIN order_items i ON i.order_id=o.id
                WHERE o.created_at >= now() - interval '168 hours' AND o.created_at <= now()
                  AND o.status='DELIVERED' AND o.payment_status='PAID'
                GROUP BY i.product_id
                ORDER BY count(DISTINCT o.user_id) DESC, sum(i.quantity) DESC,
                         max(o.created_at) DESC, i.product_id
                """).stream().map(row -> row.get("id")).toList());
    }
}
