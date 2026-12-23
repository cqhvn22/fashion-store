package com.fashion.catalog;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fashion.common.Api;
import com.fashion.common.Sql;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.time.MonthDay;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;
import javax.sql.DataSource;

@Path("/api/v1")
@Produces(MediaType.APPLICATION_JSON)
public class StoreThemeResource {
    private static final Set<String> KEYS = Set.of("xuan", "ha", "thu", "dong", "noel", "tet", "halloween", "trung-thu", "bien");
    private static final Set<String> HOLIDAYS = Set.of("noel", "tet", "halloween", "trung-thu", "bien");

    @Inject DataSource database;
    @Inject ObjectMapper mapper;

    public record Appearance(String brand, String ink, String accent, String page, Integer radius,
                             String font, Boolean effects, Boolean intro, String cover) {
        private static boolean color(String value) {
            return value == null || value.matches("#[a-fA-F0-9]{6}");
        }

        boolean valid() {
            return color(brand) && color(ink) && color(accent) && color(page)
                    && (radius == null || (radius >= 0 && radius <= 24))
                    && (font == null || Set.of("sans", "serif").contains(font))
                    && (cover == null || cover.matches("/api/v1/media/[0-9a-f-]{36}[.](jpg|png|webp)"));
        }
    }

    public record Theme(boolean enabled, String headline, String message, String startMd,
                        String endMd, Appearance appearance) {}
    public record Settings(String mode, boolean useWeather, Map<String, Theme> seasons) {}

    @GET @Path("/store-theme")
    public Map<String, Object> current() throws JsonProcessingException {
        var row = Sql.one(database, "SELECT settings::text AS settings FROM storefront_theme WHERE singleton");
        return Api.ok(row == null ? Map.of("mode", "off") : mapper.readValue((String) row.get("settings"), Settings.class));
    }

    private static boolean validDate(String value) {
        if (value == null) return false;
        try { MonthDay.parse("--" + value); return true; }
        catch (DateTimeParseException e) { return false; }
    }

    @PUT @Path("/admin/store-theme")
    @RolesAllowed("ADMIN")
    @Consumes(MediaType.APPLICATION_JSON)
    public Map<String, Object> save(Settings input) throws JsonProcessingException {
        Api.require(input != null && input.mode() != null && input.seasons() != null
                && input.seasons().keySet().equals(KEYS), 400, "INVALID_THEME", "Thiếu cấu hình giao diện");
        for (var entry : input.seasons().entrySet()) {
            Theme theme = entry.getValue();
            boolean holiday = HOLIDAYS.contains(entry.getKey());
            Api.require(theme != null && theme.headline() != null && theme.headline().length() <= 80
                    && (theme.appearance() == null || theme.appearance().valid())
                    && theme.message() != null && theme.message().length() <= 240
                    && (holiday ? validDate(theme.startMd()) && validDate(theme.endMd())
                                : theme.startMd() == null && theme.endMd() == null),
                    400, "INVALID_THEME", "Nội dung hoặc lịch áp dụng không hợp lệ");
        }
        Api.require(Set.of("auto", "off").contains(input.mode()) || KEYS.stream().anyMatch(
                key -> input.mode().equals("force:" + key) && input.seasons().get(key).enabled()),
                400, "INVALID_THEME", "Hãy bật chủ đề được chọn");
        Sql.update(database, "INSERT INTO storefront_theme (settings) VALUES (?::jsonb) "
                + "ON CONFLICT (singleton) DO UPDATE SET settings=excluded.settings,updated_at=now()",
                mapper.writeValueAsString(input));
        return Api.ok(input);
    }
}
