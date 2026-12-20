package com.fashion.auth;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import io.quarkus.elytron.security.common.BcryptUtil;
import io.quarkus.scheduler.Scheduled;
import io.smallrye.jwt.build.Jwt;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.jwt.JsonWebToken;

@Path("/api/v1/auth")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
public class AuthResource {
    @Inject DataSource database;
    @Inject JsonWebToken jwt;
    @Inject RegistrationVerification registrationVerification;
    @ConfigProperty(name = "auth.jwt.secret") String secret;
    @ConfigProperty(name = "auth.jwt.ttl-seconds") long ttlSeconds;
    private final SecureRandom random = new SecureRandom();

    public record Register(String fullName, String email, String phone, String password, Boolean newsletter) {}
    public record Login(String email, String password) {}
    public record Refresh(String refreshToken) {}
    public record QrApproval(String approvalToken) {}
    public record QrClaim(String claimToken) {}

    @POST @Path("/register")
    public Map<String, Object> register(Register request) throws java.sql.SQLException {
        Api.require(request != null && InputRules.email(request.email())
                && InputRules.text(request.fullName(), 150) && request.phone() != null
                && request.phone().matches("0[0-9]{9}"),
                400, "INVALID_INPUT", "Email, tên hoặc mật khẩu không hợp lệ");
        InputRules.password(request.password());
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        return Api.ok(registrationVerification.start(email, request));
    }

    public record VerifyEmail(UUID registrationId, String code) {}
    public record ResendVerification(UUID registrationId) {}

    @POST @Path("/verify-email")
    public Map<String, Object> verifyEmail(VerifyEmail request) throws java.sql.SQLException {
        return Api.ok(registrationVerification.verify(request));
    }

    @POST @Path("/resend-verification")
    public Map<String, Object> resendVerification(ResendVerification request) throws java.sql.SQLException {
        return Api.ok(registrationVerification.resend(request));
    }

    @POST @Path("/verification-status")
    public Map<String, Object> verificationStatus(ResendVerification request) {
        return Api.ok(registrationVerification.deliveryStatus(request));
    }

    @POST @Path("/login")
    public Map<String, Object> login(Login request) {
        Api.require(request != null && InputRules.email(request.email()) && request.password() != null,
                400, "INVALID_INPUT", "Thiếu email hoặc mật khẩu");
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(false);
            Map<String, Object> row = Sql.one(connection,
                    "SELECT id,email,full_name,phone,avatar_url,role,status,created_at,password_hash,session_version FROM users WHERE lower(email)=? FOR SHARE",
                    request.email().trim().toLowerCase(Locale.ROOT));
            Api.require(row != null && "ACTIVE".equals(row.get("status"))
                    && BcryptUtil.matches(request.password(), (String) row.get("passwordHash")),
                    401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng");
            Map<String, Object> session = createSession(connection, row);
            connection.commit();
            return Api.ok(session);
        } catch (java.sql.SQLException error) {
            throw new IllegalStateException("Login failed", error);
        }
    }

    @POST @Path("/qr/start")
    public Map<String, Object> startQr() {
        String claim = randomToken();
        String approval = randomToken();
        Sql.update(database, "INSERT INTO qr_login_challenges(claim_hash,approval_hash) VALUES (?,?)",
                hash(claim), hash(approval));
        return Api.ok(Map.of("claimToken", claim, "approvalToken", approval));
    }

    @POST @Path("/qr/approve")
    @RolesAllowed({"USER", "ADMIN"})
    public Map<String, Object> approveQr(QrApproval request) throws SQLException {
        Api.require(request != null && validQrToken(request.approvalToken()), 400,
                "INVALID_QR", "Mã QR không hợp lệ.");
        UUID userId = UUID.fromString(jwt.getSubject());
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(false);
            var account = Sql.one(connection, "SELECT status,session_version FROM users WHERE id=? FOR SHARE", userId);
            Object version = jwt.getClaim("sessionVersion");
            Api.require(account != null && "ACTIVE".equals(account.get("status"))
                    && account.get("sessionVersion").toString().equals(version == null ? "0" : version.toString()),
                    401, "INVALID_TOKEN", "Phiên trên điện thoại đã hết hạn. Vui lòng đăng nhập lại.");
            int approved = Sql.update(connection, """
                    UPDATE qr_login_challenges
                    SET approved_user_id=?, approved_session_version=?
                    WHERE approval_hash=? AND approved_user_id IS NULL AND expires_at>clock_timestamp()
                    """, userId, account.get("sessionVersion"), hash(request.approvalToken()));
            Api.require(approved == 1, 409, "QR_UNAVAILABLE", "Mã QR đã hết hạn hoặc đã được xác nhận.");
            connection.commit();
            return Api.ok(Map.of("status", "approved"));
        }
    }

    @POST @Path("/qr/claim")
    public Map<String, Object> claimQr(QrClaim request) throws SQLException {
        Api.require(request != null && validQrToken(request.claimToken()), 400, "INVALID_QR", "Mã QR không hợp lệ.");
        String claimHash = hash(request.claimToken());
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(false);
            var challenge = Sql.one(connection, """
                    SELECT approved_user_id,approved_session_version FROM qr_login_challenges
                    WHERE claim_hash=? AND expires_at>clock_timestamp() FOR UPDATE
                    """, claimHash);
            if (challenge == null) return Api.ok(Map.of("status", "expired"));
            if (challenge.get("approvedUserId") == null) return Api.ok(Map.of("status", "pending"));
            var account = Sql.one(connection, """
                    SELECT id,email,full_name,phone,avatar_url,role,status,created_at,session_version
                    FROM users WHERE id=? AND status='ACTIVE' AND session_version=? FOR SHARE
                    """, challenge.get("approvedUserId"), challenge.get("approvedSessionVersion"));
            int consumed = Sql.update(connection,
                    "DELETE FROM qr_login_challenges WHERE claim_hash=? AND expires_at>clock_timestamp()", claimHash);
            if (consumed == 0 || account == null) {
                connection.commit();
                return Api.ok(Map.of("status", "expired"));
            }
            Map<String, Object> session = createSession(connection, account);
            connection.commit();
            return Api.ok(Map.of("status", "approved", "session", session));
        }
    }

    @Scheduled(every = "5m")
    void removeExpiredQrChallenges() {
        Sql.update(database, "DELETE FROM qr_login_challenges WHERE expires_at<=now()");
    }

    private static boolean validQrToken(String token) {
        return token != null && token.matches("[A-Za-z0-9_-]{43}");
    }

    @POST @Path("/refresh")
    public Map<String, Object> refresh(Refresh request) {
        Api.require(request != null && request.refreshToken() != null, 400,
                "INVALID_INPUT", "Thiếu refresh token");
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(false);
            String tokenHash = hash(request.refreshToken());
            Map<String, Object> account = Sql.one(connection, """
                    SELECT u.id,u.role,u.status,u.session_version FROM users u
                    JOIN refresh_tokens r ON r.user_id=u.id WHERE r.token_hash=? FOR SHARE OF u
                    """, tokenHash);
            Api.require(account != null && "ACTIVE".equals(account.get("status")), 401,
                    "INVALID_TOKEN", "Tài khoản không khả dụng");
            Map<String, Object> token = Sql.one(connection,
                    "SELECT id FROM refresh_tokens WHERE token_hash=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now()) FOR UPDATE", tokenHash);
            Api.require(token != null, 401, "INVALID_TOKEN", "Refresh token không hợp lệ");
            UUID id = (UUID) account.get("id");
            Sql.update(connection, "UPDATE refresh_tokens SET revoked_at=now() WHERE id=?", token.get("id"));
            String next = randomToken();
            Sql.update(connection, "INSERT INTO refresh_tokens(id,user_id,token_hash) VALUES (?,?,?)",
                    UUID.randomUUID(), id, hash(next));
            connection.commit();
            return Api.ok(Map.of("accessToken", accessToken(id, account),
                    "refreshToken", next));
        } catch (java.sql.SQLException error) {
            throw new IllegalStateException("Refresh failed", error);
        }
    }

    @POST @Path("/logout")
    @RolesAllowed({"USER", "ADMIN"})
    public Map<String, Object> logout(Refresh request) {
        if (request != null && request.refreshToken() != null) {
            Sql.update(database, "UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=? AND user_id=?",
                    hash(request.refreshToken()), UUID.fromString(jwt.getSubject()));
        }
        return Api.ok(Map.of());
    }

    private Map<String, Object> createSession(Connection connection, Map<String, Object> account) throws SQLException {
        UUID id = (UUID) account.get("id");
        String refresh = randomToken();
        Sql.update(connection, "INSERT INTO refresh_tokens(id,user_id,token_hash) VALUES (?,?,?)",
                UUID.randomUUID(), id, hash(refresh));
        String access = accessToken(id, account);
        account.remove("passwordHash");
        account.remove("sessionVersion");
        return Map.of("user", account, "accessToken", access, "refreshToken", refresh);
    }

    private String accessToken(UUID id, Map<String, Object> account) {
        return Jwt.issuer("fashion-auth").subject(id.toString()).upn(id.toString())
                .groups(Set.of(account.get("role").toString())).claim("sessionVersion", account.get("sessionVersion"))
                .claim("exp", Instant.now().plusSeconds(ttlSeconds).getEpochSecond())
                .signWithSecret(secret);
    }


    private String randomToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
