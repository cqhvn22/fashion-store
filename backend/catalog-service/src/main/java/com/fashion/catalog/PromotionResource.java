package com.fashion.catalog;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;

@Path("/api/v1/admin/promotions")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
@RolesAllowed("ADMIN")
public class PromotionResource {
    @Inject DataSource database;
    @Inject AiIndexNotifier aiIndex;

    public record PromotionInput(
            UUID productId,
            List<UUID> productIds,
            String targetType,
            List<UUID> categoryIds,
            List<UUID> excludedProductIds,
            String name,
            String discountType,
            Long discountValue,
            Instant startsAt,
            Instant endsAt,
            Boolean isEnabled
    ) {}

    private static final String CAMPAIGN_ROWS = """
            SELECT c.id, c.target_type, c.category_ids, c.excluded_product_ids,
                   CASE WHEN count(DISTINCT p.product_id)=1 AND c.target_type='PRODUCT'
                        THEN (min(p.product_id::text))::uuid END AS product_id,
                   CASE WHEN count(DISTINCT p.product_id)=1 AND c.target_type='PRODUCT'
                        THEN min(product.name) END AS product_name,
                   array_agg(DISTINCT p.product_id ORDER BY p.product_id) AS product_ids,
                   p.name, p.discount_type, p.discount_value, p.starts_at, p.ends_at,
                   bool_or(p.is_enabled) AS is_enabled, min(p.created_at) AS created_at,
                   max(p.updated_at) AS updated_at, count(DISTINCT p.product_id) AS applied_count,
                   CASE WHEN NOT bool_or(p.is_enabled) THEN 'DISABLED'
                        WHEN p.starts_at>now() THEN 'SCHEDULED'
                        WHEN p.ends_at<=now() THEN 'ENDED' ELSE 'ACTIVE' END AS state
            FROM promotion_campaigns c
            JOIN product_promotions p ON p.campaign_id=c.id
            JOIN products product ON product.id=p.product_id
            """;

    private static final String CAMPAIGN_GROUPING = """
             GROUP BY c.id, p.name, p.discount_type, p.discount_value, p.starts_at, p.ends_at
             ORDER BY min(p.created_at) DESC
            """;

    @GET
    public Map<String, Object> list() {
        try (Connection connection = database.getConnection()) {
            return Api.ok(campaigns(connection, CAMPAIGN_ROWS + CAMPAIGN_GROUPING));
        } catch (SQLException error) {
            throw new IllegalStateException("Promotion listing failed", error);
        }
    }

    @POST
    public Map<String, Object> create(PromotionInput input) {
        return save(UUID.randomUUID(), input, true);
    }

    @PUT @Path("/{id}")
    public Map<String, Object> update(@PathParam("id") UUID id, PromotionInput input) {
        return save(id, input, false);
    }

    private Map<String, Object> save(UUID id, PromotionInput input, boolean creating) {
        String scope = validate(input);
        List<UUID> categories = "CATEGORY".equals(scope) ? input.categoryIds() : List.of();
        List<UUID> exclusions = input.excludedProductIds() == null ? List.of() : input.excludedProductIds();
        Timestamp starts = Timestamp.from(input.startsAt());
        Timestamp ends = Timestamp.from(input.endsAt());
        Map<String, Object> result;
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(false);
            Array categoryIds = uuidArray(connection, categories);
            Array excludedIds = uuidArray(connection, exclusions);
            if (creating) {
                Sql.update(connection, """
                        INSERT INTO promotion_campaigns(id,target_type,category_ids,excluded_product_ids) VALUES (?,?,?,?)
                        """, id, scope, categoryIds, excludedIds);
            } else {
                int updated = Sql.update(connection, """
                        UPDATE promotion_campaigns SET target_type=?,category_ids=?,excluded_product_ids=? WHERE id=?
                        """, scope, categoryIds, excludedIds, id);
                Api.require(updated == 1, 404, "NOT_FOUND", "Không tìm thấy chương trình giảm giá");
            }
            List<UUID> targets = resolveTargetProductIds(connection, input, scope, categoryIds, exclusions);
            Api.require(!targets.isEmpty(), 400, "NO_TARGET_PRODUCTS", "Không tìm thấy sản phẩm áp dụng nào");
            Array productIds = uuidArray(connection, targets);
            var locked = Sql.list(connection, "SELECT id FROM products WHERE id=ANY(?) ORDER BY id FOR UPDATE", productIds);
            Api.require(locked.size() == targets.size(), 404, "PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm");

            if (targets.size() == 1 && "PRODUCT".equals(scope)) {
                checkSingleProduct(connection, id, targets.getFirst(), input);
            } else if (input.isEnabled()) {
                Api.require(ends.toInstant().isAfter(Instant.now()), 400,
                        "PROMOTION_ENDED", "Thời gian kết thúc phải ở tương lai");
                Sql.update(connection, """
                        UPDATE product_promotions SET is_enabled=false, updated_at=now()
                        WHERE product_id=ANY(?) AND campaign_id<>? AND is_enabled AND starts_at<? AND ends_at>?
                        """, productIds, id, ends, starts);
            }

            Sql.update(connection, "DELETE FROM product_promotions WHERE campaign_id=? AND NOT (product_id=ANY(?))",
                    id, productIds);
            for (UUID productId : targets) {
                int updated = Sql.update(connection, """
                        UPDATE product_promotions SET name=?,discount_type=?,discount_value=?,starts_at=?,ends_at=?,
                        is_enabled=?,updated_at=now() WHERE campaign_id=? AND product_id=?
                        """, input.name().trim(), input.discountType(), input.discountValue(), starts, ends,
                        input.isEnabled(), id, productId);
                if (updated == 0) {
                    Sql.update(connection,
                            """
                            INSERT INTO product_promotions(id,campaign_id,product_id,name,discount_type,discount_value,
                                starts_at,ends_at,is_enabled) VALUES (?,?,?,?,?,?,?,?,?)
                            """, UUID.randomUUID(), id, productId, input.name().trim(), input.discountType(),
                            input.discountValue(), starts, ends, input.isEnabled());
                }
            }
            result = campaigns(connection, CAMPAIGN_ROWS + " WHERE c.id=? " + CAMPAIGN_GROUPING, id).getFirst();
            connection.commit();
        } catch (SQLException error) {
            throw new IllegalStateException("Promotion save failed", error);
        }
        aiIndex.productChanged();
        return Api.ok(result);
    }

    @DELETE @Path("/{id}")
    public Map<String, Object> delete(@PathParam("id") UUID id) {
        Sql.update(database, "DELETE FROM promotion_campaigns WHERE id=?", id);
        aiIndex.productChanged();
        return Api.ok(Map.of());
    }

    private List<UUID> resolveTargetProductIds(Connection connection, PromotionInput input, String scope,
            Array categoryIds, List<UUID> excluded) throws SQLException {
        if ("PRODUCT".equals(scope)) {
            List<UUID> selected = input.productIds() != null && !input.productIds().isEmpty()
                    ? input.productIds() : List.of(input.productId());
            return selected.stream().distinct().filter(id -> !excluded.contains(id)).toList();
        }
        List<Map<String, Object>> rows;
        if ("CATEGORY".equals(scope)) {
            String sql = "SELECT p.id FROM products p WHERE p.status='ACTIVE' AND p.category_id IN ("
                    + "WITH RECURSIVE cat_tree AS ("
                    + "  SELECT id FROM categories WHERE id = ANY(?) "
                    + "  UNION "
                    + "  SELECT c.id FROM categories c JOIN cat_tree ct ON c.parent_id = ct.id"
                    + ") SELECT id FROM cat_tree)";
            rows = Sql.list(connection, sql, categoryIds);
        } else {
            rows = Sql.list(connection, "SELECT id FROM products WHERE status='ACTIVE'");
        }
        return rows.stream().map(row -> (UUID) row.get("id")).filter(id -> !excluded.contains(id)).toList();
    }

    private static Array uuidArray(Connection connection, List<UUID> ids) throws SQLException {
        return connection.createArrayOf("uuid", ids.toArray(UUID[]::new));
    }

    private static List<Map<String, Object>> campaigns(Connection connection, String sql, Object... args)
            throws SQLException {
        var rows = Sql.list(connection, sql, args);
        for (var row : rows) {
            for (String field : List.of("categoryIds", "excludedProductIds", "productIds")) {
                Array array = (Array) row.get(field);
                row.put(field, array.getArray());
                array.free();
            }
        }
        return rows;
    }

    private String validate(PromotionInput input) {
        Api.require(input != null, 400, "INVALID_PROMOTION", "Thiếu dữ liệu chương trình");
        boolean hasProducts = input.productId() != null || input.productIds() != null && !input.productIds().isEmpty();
        String scope = input.targetType() == null ? (hasProducts ? "PRODUCT" : "ALL")
                : input.targetType().toUpperCase(Locale.ROOT);
        boolean hasTarget = switch (scope) {
            case "PRODUCT" -> hasProducts;
            case "CATEGORY" -> input.categoryIds() != null && !input.categoryIds().isEmpty();
            case "ALL" -> true;
            default -> false;
        };
        Api.require(hasTarget && input.name() != null
                && !input.name().isBlank() && input.name().trim().length() <= 150
                && input.discountType() != null && List.of("PERCENT", "FIXED").contains(input.discountType())
                && input.discountValue() != null && input.discountValue() > 0
                && ("FIXED".equals(input.discountType()) || input.discountValue() <= 99)
                && input.startsAt() != null && input.endsAt() != null
                && input.startsAt().isBefore(input.endsAt()) && input.isEnabled() != null,
                400, "INVALID_PROMOTION", "Kiểm tra tên, mức giảm và thời gian áp dụng");
        return scope;
    }

    private void checkSingleProduct(Connection connection, UUID campaignId, UUID productId, PromotionInput input)
            throws SQLException {
        if (!Boolean.TRUE.equals(input.isEnabled())) return;
        Api.require(input.endsAt().isAfter(Instant.now()), 400,
                "PROMOTION_ENDED", "Thời gian kết thúc phải ở tương lai");
        Map<String, Object> overlap = Sql.one(connection,
                "SELECT id FROM product_promotions WHERE product_id=? AND campaign_id<>? AND is_enabled "
                + "AND starts_at<? AND ends_at>? LIMIT 1",
                productId, campaignId, Timestamp.from(input.endsAt()), Timestamp.from(input.startsAt()));
        Api.require(overlap == null, 409, "PROMOTION_OVERLAP",
                "Sản phẩm đã có chương trình giảm giá trong khoảng thời gian này");
        Map<String, Object> price = Sql.one(connection,
                "SELECT min(price) AS minimum FROM product_variants WHERE product_id=? AND is_active",
                productId);
        Api.require(price != null && price.get("minimum") != null,
                400, "NO_ACTIVE_VARIANT", "Sản phẩm cần có biến thể đang bán");
        long minimum = ((Number) price.get("minimum")).longValue();
        long finalPrice = "PERCENT".equals(input.discountType())
                ? (long) Math.floor(minimum * (100 - input.discountValue()) / 100.0)
                : minimum - input.discountValue();
        Api.require(finalPrice >= 1000, 400, "INVALID_DISCOUNT",
                "Mức giảm làm giá một biến thể thấp hơn 1.000 VND");
    }
}
