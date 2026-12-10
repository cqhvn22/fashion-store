package com.fashion.auth;

import com.fashion.common.Api;
import com.fashion.common.Sql;
import io.quarkus.elytron.security.common.BcryptUtil;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@ApplicationScoped
class RegistrationVerification {
    private static final String INVALID_CODE = "Mã xác minh sai hoặc đã hết hạn. Bạn có thể yêu cầu mã mới.";
    private static final String COOLDOWN = "Vui lòng đợi 60 giây trước khi yêu cầu mã mới.";

    @Inject DataSource database;
    @Inject RegistrationMail mail;
    @ConfigProperty(name = "auth.jwt.secret") String secret;
    private final SecureRandom random = new SecureRandom();

    Map<String, Object> start(String email, AuthResource.Register request) {
        Api.require(Sql.one(database, "SELECT id FROM users WHERE lower(email)=?", email) == null,
                409, "EMAIL_EXISTS", "Email đã được sử dụng");
        mail.requireConfigured();
        UUID registrationId = UUID.randomUUID();
        UUID deliveryId = UUID.randomUUID();
        String code = generateCode();
        int saved = Sql.update(database, """
                INSERT INTO pending_registrations(id,email,password_hash,full_name,phone,newsletter,code_hash,
                    code_expires_at,expires_at,delivery_id,delivery_status)
                VALUES (?,?,?,?,?,?,?,now()+interval '10 minutes',now()+interval '24 hours',?,'PENDING')
                ON CONFLICT (email) DO UPDATE SET id=excluded.id, password_hash=excluded.password_hash,
                    full_name=excluded.full_name, phone=excluded.phone, newsletter=excluded.newsletter,
                    code_hash=excluded.code_hash, attempts=0, code_sent_at=now(),
                    code_expires_at=excluded.code_expires_at, expires_at=excluded.expires_at,
                    delivery_id=excluded.delivery_id, delivery_status=excluded.delivery_status
                WHERE pending_registrations.code_sent_at<=now()-interval '1 minute'
                """, registrationId, email, BcryptUtil.bcryptHash(request.password()), request.fullName().trim(),
                request.phone(), Boolean.TRUE.equals(request.newsletter()), digest(registrationId, code), deliveryId);
        Api.require(saved == 1, 429, "VERIFICATION_COOLDOWN", COOLDOWN);
        mail.sendCode(registrationId, deliveryId, email, code);
        return Map.of("registrationId", registrationId, "email", email, "resendAfterSeconds", 60);
    }

    Map<String, Object> resend(AuthResource.ResendVerification request) {
        Api.require(request != null && request.registrationId() != null, 400,
                "INVALID_REGISTRATION", "Phiên đăng ký không hợp lệ.");
        UUID id = request.registrationId();
        UUID deliveryId = UUID.randomUUID();
        mail.requireConfigured();
        String code = generateCode();
        var row = Sql.one(database, """
                UPDATE pending_registrations SET code_hash=?,attempts=0,code_sent_at=now(),
                    code_expires_at=now()+interval '10 minutes',delivery_id=?,delivery_status='PENDING'
                WHERE id=? AND expires_at>now() AND code_sent_at<=now()-interval '1 minute'
                RETURNING email
                """, digest(id, code), deliveryId, id);
        if (row == null) {
            Api.require(Sql.one(database, "SELECT id FROM pending_registrations WHERE id=? AND expires_at>now()", id)
                            != null,
                    400, "REGISTRATION_EXPIRED", "Phiên đăng ký đã hết hạn. Vui lòng đăng ký lại.");
            throw Api.error(429, "VERIFICATION_COOLDOWN", COOLDOWN);
        }
        mail.sendCode(id, deliveryId, (String) row.get("email"), code);
        return Map.of("resendAfterSeconds", 60);
    }

    Map<String, Object> deliveryStatus(AuthResource.ResendVerification request) {
        Api.require(request != null && request.registrationId() != null, 400,
                "INVALID_REGISTRATION", "Phiên đăng ký không hợp lệ.");
        var row = Sql.one(database, """
                SELECT CASE WHEN delivery_status='PENDING' AND code_sent_at<=now()-interval '1 minute'
                           THEN 'UNKNOWN' ELSE delivery_status END AS delivery_status
                FROM pending_registrations WHERE id=? AND expires_at>now()
                """, request.registrationId());
        Api.require(row != null, 400, "REGISTRATION_EXPIRED", "Phiên đăng ký đã hết hạn. Vui lòng đăng ký lại.");
        return row;
    }

    Map<String, Object> verify(AuthResource.VerifyEmail request) throws SQLException {
        Api.require(request != null && request.registrationId() != null && request.code() != null
                && request.code().matches("[0-9]{6}"), 400, "INVALID_CODE", INVALID_CODE);
        UUID id = request.registrationId();
        String email = null;
        boolean duplicate = false;
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(false);
            var pending = Sql.one(connection, """
                    SELECT email,password_hash,full_name,phone,newsletter,code_hash FROM pending_registrations
                    WHERE id=? AND expires_at>now() AND code_expires_at>now() AND attempts<5 FOR UPDATE
                    """, id);
            if (pending != null) {
                if (MessageDigest.isEqual(digest(id, request.code()).getBytes(StandardCharsets.US_ASCII),
                        ((String) pending.get("codeHash")).getBytes(StandardCharsets.US_ASCII))) {
                    email = (String) pending.get("email");
                    duplicate = Sql.update(connection, """
                            INSERT INTO users(id,email,password_hash,full_name,phone)
                            VALUES (?,?,?,?,?) ON CONFLICT (lower(email)) DO NOTHING
                            """, id, email, pending.get("passwordHash"), pending.get("fullName"),
                            pending.get("phone")) == 0;
                    if (!duplicate && Boolean.TRUE.equals(pending.get("newsletter"))) {
                        Sql.update(connection, NewsletterResource.SUBSCRIBE, email, UUID.randomUUID());
                    }
                    Sql.update(connection, "DELETE FROM pending_registrations WHERE id=?", id);
                } else {
                    Sql.update(connection, "UPDATE pending_registrations SET attempts=attempts+1 WHERE id=?", id);
                }
            }
            connection.commit();
        }
        Api.require(!duplicate, 409, "EMAIL_EXISTS", "Email đã được sử dụng");
        Api.require(email != null, 400, "INVALID_CODE", INVALID_CODE);
        return Map.of("email", email);
    }

    @Scheduled(every = "1h")
    void removeExpired() {
        Sql.update(database, "DELETE FROM pending_registrations WHERE expires_at<=now()");
    }

    private String generateCode() {
        return String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
    }

    private String digest(UUID id, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(("registration:" + id + ":" + code)
                    .getBytes(StandardCharsets.US_ASCII)));
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException(error);
        }
    }
}
