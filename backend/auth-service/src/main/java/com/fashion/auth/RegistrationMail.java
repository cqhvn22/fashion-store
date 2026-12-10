package com.fashion.auth;

import com.fashion.common.Sql;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.ObservesAsync;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import javax.sql.DataSource;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@ApplicationScoped
class RegistrationMail {
    private static final Logger LOG = Logger.getLogger(RegistrationMail.class);
    private static final String SUBJECT = "Xác minh email đăng ký FashionHub";
    private static final URI MAILPIT = URI.create("http://mailpit:8025/api/v1/send");
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    @Inject ResendMail resend;
    @Inject ObjectMapper json;
    @Inject DataSource database;
    @Inject Event<VerificationCode> mail;
    @ConfigProperty(name = "registration.mailpit.enabled", defaultValue = "false") boolean mailpitEnabled;

    record VerificationCode(UUID registrationId, UUID deliveryId, String email, String code) {}

    void requireConfigured() {
        if (!mailpitEnabled) resend.requireConfigured();
    }

    void sendCode(UUID registrationId, UUID deliveryId, String email, String code) {
        VerificationCode message = new VerificationCode(registrationId, deliveryId, email, code);
        mail.fireAsync(message).exceptionally(error -> {
            LOG.warn("Registration verification mail task failed");
            recordStatus(message, false);
            return null;
        });
    }

    void deliver(@ObservesAsync VerificationCode verification) {
        String plain = "Mã xác minh đăng ký FashionHub của bạn là " + verification.code()
                + ". Mã có hiệu lực trong 10 phút. Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.";
        String html = """
                <div style="background:#f5f5f5;padding:24px;font-family:Arial,sans-serif">
                <div style="background:white;max-width:500px;margin:auto;padding:32px;color:#181818">
                <strong style="color:#d90016">FASHIONHUB</strong><h1>Xác minh email đăng ký</h1>
                <p>Nhập mã sau để hoàn tất đăng ký. Mã có hiệu lực trong 10 phút.</p>
                <p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#f5f5f5;padding:16px;text-align:center">%s</p>
                <p>Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.</p></div></div>
                """.formatted(verification.code());
        if (mailpitEnabled) {
            recordStatus(verification, sendToMailpit(verification.email(), html, plain));
            return;
        }
        String key = "registration/" + verification.deliveryId();
        var result = resend.send(verification.email(), SUBJECT, html, plain, key, Map.of());
        if (result.retryable() && result.retryAfter() <= 5) {
            try {
                Thread.sleep(Duration.ofSeconds(result.retryAfter()));
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                recordStatus(verification, false);
                return;
            }
            result = resend.send(verification.email(), SUBJECT, html, plain, key, Map.of());
        }
        if (!result.accepted()) LOG.warn("Registration verification mail was not accepted by Resend");
        recordStatus(verification, result.accepted());
    }

    private void recordStatus(VerificationCode message, boolean accepted) {
        Sql.update(database, """
                UPDATE pending_registrations SET delivery_status=? WHERE id=? AND delivery_id=?
                """, accepted ? "ACCEPTED" : "FAILED", message.registrationId(), message.deliveryId());
    }

    private boolean sendToMailpit(String recipient, String html, String plain) {
        try {
            var payload = Map.of("From", Map.of("Email", "no-reply@fashionhub.local", "Name", "FashionHub"),
                    "To", List.of(Map.of("Email", recipient)), "Subject", SUBJECT, "Text", plain, "HTML", html);
            var request = HttpRequest.newBuilder(MAILPIT).timeout(Duration.ofSeconds(8))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
            int status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (status >= 200 && status < 300) return true;
            LOG.warnf("Mailpit rejected registration mail (HTTP %d)", status);
        } catch (IOException error) {
            LOG.warn("Could not deliver registration mail to Mailpit");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        }
        return false;
    }
}
