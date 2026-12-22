package com.fashion.catalog;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fashion.common.Sql;
import io.quarkus.runtime.StartupEvent;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.time.Duration;
import javax.sql.DataSource;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

@ApplicationScoped
public class WeeklyProductRanking {
    private static final Logger LOG = Logger.getLogger(WeeklyProductRanking.class);
    @ConfigProperty(name = "review.order.url") String orderUrl;
    @ConfigProperty(name = "internal.api.key") String internalKey;
    @Inject DataSource database;
    @Inject ObjectMapper json;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    void start(@Observes StartupEvent event) {
        refreshIfDue();
    }

    // Poll only the singleton timestamp. A failed refresh retries next minute,
    // while a successful one survives restarts and is reused for six hours.
    @Scheduled(every = "1m", delayed = "1m", concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void refreshIfDue() {
        try (Connection db = database.getConnection()) {
            db.setAutoCommit(false);
            try {
                if (Sql.one(db, """
                        SELECT singleton FROM weekly_rank_refresh
                        WHERE refreshed_at IS NULL OR refreshed_at <= now() - interval '6 hours'
                        FOR UPDATE SKIP LOCKED
                        """) == null) {
                    db.rollback();
                    return;
                }
                HttpRequest request = HttpRequest.newBuilder(URI.create(orderUrl + "/api/v1/internal/weekly-products"))
                        .header("X-Internal-Key", internalKey).timeout(Duration.ofSeconds(15)).GET().build();
                var response = client.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() != 200) throw new IllegalStateException("Order HTTP " + response.statusCode());
                var ids = json.readTree(response.body()).path("data");
                if (!ids.isArray()) throw new IllegalStateException("Missing product ranking");
                Sql.update(db, "DELETE FROM weekly_product_rank");
                Sql.update(db, """
                        INSERT INTO weekly_product_rank(product_id, position)
                        SELECT value::uuid, ordinality
                        FROM jsonb_array_elements_text(CAST(? AS jsonb)) WITH ORDINALITY
                        """, ids.toString());
                Sql.update(db, "UPDATE weekly_rank_refresh SET refreshed_at=now()");
                db.commit();
                LOG.infof("Updated weekly ranking for %d products", ids.size());
            } catch (Exception error) {
                db.rollback();
                throw error;
            }
        } catch (Exception error) {
            if (error instanceof InterruptedException) Thread.currentThread().interrupt();
            LOG.warn("Keeping previous weekly ranking until retry", error);
        }
    }
}
