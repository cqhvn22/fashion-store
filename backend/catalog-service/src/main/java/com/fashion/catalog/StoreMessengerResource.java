package com.fashion.catalog;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.util.Map;
import javax.sql.DataSource;

@Path("/api/v1")
@Produces(MediaType.APPLICATION_JSON)
public class StoreMessengerResource {
    @Inject DataSource database;

    public record Settings(boolean enabled, String page) {}

    @GET @Path("/store-theme/messenger")
    public Map<String, Object> current() {
        var row = Sql.one(database, "SELECT enabled, page FROM storefront_messenger WHERE singleton");
        return Api.ok(row == null ? new Settings(false, "") : row);
    }

    @PUT @Path("/admin/store-theme/messenger")
    @RolesAllowed("ADMIN")
    @Consumes(MediaType.APPLICATION_JSON)
    public Map<String, Object> save(Settings input) {
        Api.require(input != null && input.page() != null && (
                (!input.enabled() && input.page().isEmpty()) ||
                input.page().matches("[A-Za-z0-9][A-Za-z0-9.]{3,98}[A-Za-z0-9]")),
                400, "INVALID_MESSENGER", "Tên người dùng hoặc ID Fanpage không hợp lệ");
        Sql.update(database, "INSERT INTO storefront_messenger (enabled,page) VALUES (?,?) "
                + "ON CONFLICT (singleton) DO UPDATE SET enabled=excluded.enabled,page=excluded.page",
                input.enabled(), input.page());
        return Api.ok(input);
    }
}
