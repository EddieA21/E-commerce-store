package com.eddieahiati.ecommerce.events;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

@Service
public class ActivityEventPublisher {
    private static final Logger logger = LoggerFactory.getLogger(ActivityEventPublisher.class);

    private final ApplicationEventPublisher eventPublisher;
    private final RestClient restClient;
    private final String collectorUrl;

    public ActivityEventPublisher(
            ApplicationEventPublisher eventPublisher,
            RestClient restClient,
            @Value("${metrics.collector.url}") String collectorUrl) {
        this.eventPublisher = eventPublisher;
        this.restClient = restClient;
        this.collectorUrl = collectorUrl;
    }

    public void publish(String type, String level, String message) {
        eventPublisher.publishEvent(new StoreActivityEvent(type, level, message));
    }

    @Async("activityEventExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void forward(StoreActivityEvent event) {
        if (collectorUrl.isBlank()) {
            return;
        }

        var payload = List.of(Map.of(
                "source", "ecommerce-store",
                "type", event.type(),
                "level", event.level(),
                "message", event.message()));

        try {
            restClient.post()
                    .uri(collectorUrl)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception exception) {
            logger.warn("Could not forward activity event '{}' to the metrics collector", event.type());
        }
    }
}