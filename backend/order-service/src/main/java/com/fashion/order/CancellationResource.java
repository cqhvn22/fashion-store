package com.fashion.order;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import io.quarkus.scheduler.Scheduled;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.jboss.logging.Logger;

@Path("/api/v1")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
public class CancellationResource {
    @Inject DataSource database;
    @Inject JsonWebToken jwt;
    @Inject OrderResource orders;
    @Inject CatalogClient catalog;
    private static final Logger LOG = Logger.getLogger(CancellationResource.class);

    public record Recipient(String bank, String accountNumber, String holder) {}
    public record Decision(String action, String reason, String reference) {}

    static String clean(String value, int min, int max) {
        String text = value == null ? "" : value.strip();
        Api.require(text.length() >= min && text.length() <= max
                && text.codePoints().noneMatch(Character::isISOControl),
                400, "INVALID_INPUT", "Kiểm tra lại thông tin yêu cầu hủy");
        return text;
    }

    static Recipient validate(Recipient input) {
        Api.require(input != null, 400, "INVALID_RECIPIENT", "Thiếu thông tin nhận tiền");
        String account = clean(input.accountNumber(), 4, 30);
        String name = clean(input.holder(), 2, 120);
        String bank = clean(input.bank(), 2, 100);
        Api.require(account.matches("[0-9]+") && name.codePoints().anyMatch(Character::isLetter)
                && bank.codePoints().anyMatch(Character::isLetter),
                400, "INVALID_RECIPIENT", "Kiểm tra ngân hàng, số tài khoản và tên chủ tài khoản");
        return new Recipient(bank, account, name);
    }

    // All writers lock the order first, including fulfillment in OrderResource.
    private Map<String,Object> lock(Connection c, UUID id, UUID owner) throws SQLException {
        var row = Sql.one(c, "SELECT user_id,checkout_id,order_code,status,payment_method,payment_status "
                + "FROM orders WHERE id=? FOR UPDATE", id);
        Api.require(row != null && (owner == null || owner.equals(row.get("userId"))),
                404, "NOT_FOUND", "Không tìm thấy đơn hàng");
        Api.require("PAYOS".equals(row.get("paymentMethod")) && "PAID".equals(row.get("paymentStatus")),
                409, "NOT_PAID", "Chỉ áp dụng cho đơn PayOS đã thanh toán và chưa hoàn tiền");
        return row;
    }

    static void requireCancelable(Object status) {
        Api.require(List.of("PENDING","CONFIRMED").contains(status),
                409, "CANNOT_CANCEL", "Đơn đã chuyển trạng thái, không thể yêu cầu hủy");
    }

    @POST @Path("/orders/{id}/cancellations")
    @RolesAllowed("USER")
    public Map<String,Object> request(@PathParam("id") UUID id, Recipient input) throws SQLException {
        var recipient = validate(input);
        try (Connection c = database.getConnection()) {
            c.setAutoCommit(false);
            var order = lock(c, id, UUID.fromString(jwt.getSubject()));
            requireCancelable(order.get("status"));
            int count = Sql.update(c, """
                    INSERT INTO order_cancellations(id,order_id,status,bank,account_number,holder)
                    VALUES (?,?,'REQUESTED',?,?,?) ON CONFLICT DO NOTHING
                    """, UUID.randomUUID(), id, recipient.bank(), recipient.accountNumber(), recipient.holder());
            Api.require(count == 1, 409, "ALREADY_REQUESTED", "Đã có yêu cầu hủy cho đơn này");
            Sql.update(c, "UPDATE orders SET updated_at=now() WHERE id=?", id);
            notify(c,id,order,"REQUESTED");
            c.commit();
        }
        return Api.ok(orders.order(id,false));
    }

    @GET @Path("/admin/orders/{id}/cancellations/{requestId}")
    @RolesAllowed("ADMIN")
    public Response recipient(@PathParam("id") UUID id, @PathParam("requestId") UUID requestId) {
        var row = Sql.one(database, """
                SELECT r.bank,r.account_number,r.holder,a.provider_order_code,a.paid_at,a.amount,
                       (r.reviewed_by=?) AS can_refund
                FROM order_cancellations r JOIN orders o ON o.id=r.order_id
                JOIN payment_attempts a ON a.order_id=o.id AND a.status='PAID' AND a.amount=o.total_amount
                WHERE r.id=? AND o.id=? AND r.status IN ('REQUESTED','APPROVED')
                ORDER BY a.paid_at DESC LIMIT 1
                """, UUID.fromString(jwt.getSubject()), requestId, id);
        Api.require(row != null, 409, "CHECK_PAYMENT", "Kiểm tra lại yêu cầu và giao dịch PayOS");
        return Response.ok(Api.ok(row)).header("Cache-Control","no-store").build();
    }

    @PATCH @Path("/admin/orders/{id}/cancellations/{requestId}")
    @RolesAllowed("ADMIN")
    public Map<String,Object> decide(@PathParam("id") UUID id, @PathParam("requestId") UUID requestId,
                                     Decision decision) throws SQLException {
        Api.require(decision != null && decision.action() != null,400,"INVALID_ACTION","Thiếu thao tác");
        UUID actor = UUID.fromString(jwt.getSubject());
        try (Connection c = database.getConnection()) {
            c.setAutoCommit(false);
            var order = lock(c,id,null);
            var request = Sql.one(c,"SELECT status,reviewed_by FROM order_cancellations WHERE id=? AND order_id=? FOR UPDATE",
                    requestId,id);
            Api.require(request != null,404,"NOT_FOUND","Không tìm thấy yêu cầu");
            String action = decision.action();
            if ("REFUNDED".equals(action)) {
                Api.require("APPROVED".equals(request.get("status")) && "CANCELLED".equals(order.get("status"))
                        && actor.equals(request.get("reviewedBy")),409,"NOT_APPROVED",
                        "Chỉ người đã duyệt hủy mới được xác nhận hoàn tiền một lần");
                String reference = clean(decision.reference(), 3, 100);
                Sql.update(c, """
                        UPDATE order_cancellations SET status='REFUNDED',refunded_at=now(),refund_reference=?,
                            bank=NULL,account_number=NULL,holder=NULL WHERE id=?
                        """, reference,requestId);
                Sql.update(c,"UPDATE orders SET payment_status='REFUNDED',updated_at=now() WHERE id=?",id);
                Sql.update(c,"INSERT INTO payment_status_history(id,order_id,previous_status,status,reason) "
                        + "VALUES (?,?,'PAID','REFUNDED','MANUAL_BANK_TRANSFER')",UUID.randomUUID(),id);
            } else {
                requireCancelable(order.get("status"));
                Api.require("REQUESTED".equals(request.get("status")),409,"ALREADY_REVIEWED","Yêu cầu đã được xử lý");
                if ("REJECTED".equals(action)) {
                    Sql.update(c,"UPDATE order_cancellations SET status='REJECTED',reviewed_by=?,reviewed_at=now(),"
                            + "rejection_reason=?,bank=NULL,account_number=NULL,holder=NULL WHERE id=?",
                            actor,clean(decision.reason(),3,300),requestId);
                    Sql.update(c,"UPDATE orders SET updated_at=now() WHERE id=?",id);
                } else {
                    Api.require("APPROVED".equals(action),400,"INVALID_ACTION","Thao tác không hợp lệ");
                    Api.require(Sql.one(c,"SELECT a.id FROM payment_attempts a JOIN orders o ON o.id=a.order_id "
                            + "WHERE o.id=? AND a.status='PAID' AND a.amount=o.total_amount",id)!=null,
                            409,"CHECK_PAYMENT","Giao dịch PayOS không khớp");
                    Sql.update(c,"UPDATE order_cancellations SET status='APPROVED',reviewed_by=?,reviewed_at=now() WHERE id=?",actor,requestId);
                    Sql.update(c,"UPDATE orders SET status='CANCELLED',updated_at=now() WHERE id=?",id);
                    Sql.update(c,"INSERT INTO order_status_history(id,order_id,status,actor_id,actor_role) "
                            + "VALUES (?,?,'CANCELLED',?,'ADMIN')", UUID.randomUUID(),id,actor);
                }
            }
            notify(c,id,order,action);
            c.commit();
            if ("APPROVED".equals(action)) release(requestId,(UUID)order.get("checkoutId"));
        }
        return Api.ok(orders.order(id,true));
    }

    private void notify(Connection c,UUID id,Map<String,Object> order,String state) throws SQLException {
        boolean cancelled = "APPROVED".equals(state);
        orders.event(c,id,cancelled ? "fashion.order.cancelled.v1" : "fashion.order.status-changed.v1",
                Map.of("orderId",id,"userId",order.get("userId"),"orderCode",order.get("orderCode"),
                        "checkoutId",order.get("checkoutId"),"previousStatus",order.get("status"),
                        "status",cancelled ? "CANCELLED" : order.get("status"),
                        "cancellationStatus",state,"changedAt",Instant.now().toString()));
    }

    // Catalog release is idempotent by checkout. Retry after a gRPC outage or process restart.
    private void release(UUID requestId,UUID checkoutId) {
        try {
            catalog.release(checkoutId);
            Sql.update(database,"UPDATE order_cancellations SET stock_released_at=now() WHERE id=?",requestId);
        } catch (RuntimeException error) {
            LOG.warnf("Inventory release pending for cancellation %s",requestId);
        }
    }

    @Scheduled(every="30s", concurrentExecution=Scheduled.ConcurrentExecution.SKIP)
    void retryRelease() {
        for (var row : Sql.list(database,"SELECT r.id,o.checkout_id FROM order_cancellations r JOIN orders o ON o.id=r.order_id "
                + "WHERE r.status IN ('APPROVED','REFUNDED') AND r.stock_released_at IS NULL ORDER BY r.reviewed_at LIMIT 30")) {
            release((UUID)row.get("id"),(UUID)row.get("checkoutId"));
        }
    }
}
