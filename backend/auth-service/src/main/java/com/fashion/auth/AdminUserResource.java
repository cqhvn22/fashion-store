package com.fashion.auth;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.PATCH;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;

@Path("/api/v1/admin/users")
@RolesAllowed("ADMIN")
@Produces(MediaType.APPLICATION_JSON)
public class AdminUserResource {
    @Inject DataSource database;

    @GET
    public Map<String, Object> list() {
        return Api.ok(Sql.list(database,
                "SELECT id,email,full_name,phone,avatar_url,role,status,created_at FROM users ORDER BY created_at DESC LIMIT 500"));
    }

    public record StatusInput(String status) {}

    @PATCH @Path("/{id}/status")
    @Consumes(MediaType.APPLICATION_JSON)
    public Map<String, Object> status(@PathParam("id") UUID id, StatusInput input) {
        Api.require(input != null && ("ACTIVE".equals(input.status()) || "LOCKED".equals(input.status())),
                400, "INVALID_STATUS", "Trạng thái tài khoản không hợp lệ");
        try (var connection = database.getConnection()) {
            connection.setAutoCommit(false);
            Map<String, Object> updated = Sql.one(connection, """
                    UPDATE users SET status=?,updated_at=now(),
                        session_version=session_version+CASE WHEN status='ACTIVE' AND ?='LOCKED' THEN 1 ELSE 0 END
                    WHERE id=? AND role='USER' RETURNING id,status
                    """, input.status(), input.status(), id);
            Api.require(updated != null, 404, "CUSTOMER_NOT_FOUND", "Không tìm thấy tài khoản khách hàng");
            if ("LOCKED".equals(input.status())) {
                Sql.update(connection, "UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=? AND revoked_at IS NULL", id);
            }
            connection.commit();
            return Api.ok(updated);
        } catch (java.sql.SQLException error) {
            throw new IllegalStateException("Customer status update failed", error);
        }
    }
}
