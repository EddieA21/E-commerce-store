package com.eddieahiati.ecommerce.events;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.web.client.RestClient;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

class ActivityEventPublisherTest {
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void forwardsActivityAsCollectorLogBatch() throws Exception {
        var requestBody = new AtomicReference<String>();
        var requestToken = new AtomicReference<String>();
        var server = startCollector(201, requestBody, requestToken);

        try {
            var publisher = publisherFor(server);
            publisher.forward(new StoreActivityEvent("cart_item_added", "info", "product_id=42 quantity=1"));

            var event = objectMapper.readTree(requestBody.get()).get(0);
            assertEquals("ecommerce-store", event.get("source").asText());
            assertEquals("cart_item_added", event.get("type").asText());
            assertEquals("info", event.get("level").asText());
            assertEquals("product_id=42 quantity=1", event.get("message").asText());
            assertEquals("test-shared-token-with-more-than-32-bytes", requestToken.get());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void collectorFailureDoesNotEscapeThePublisher() throws Exception {
        var server = startCollector(503, new AtomicReference<>(), new AtomicReference<>());

        try {
            var publisher = publisherFor(server);
            assertDoesNotThrow(() -> publisher.forward(
                    new StoreActivityEvent("payment_succeeded", "info", "order_id=7")));
        } finally {
            server.stop(0);
        }
    }

    private HttpServer startCollector(
            int status,
            AtomicReference<String> requestBody,
            AtomicReference<String> requestToken) throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/metrics", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            requestToken.set(exchange.getRequestHeaders().getFirst("X-Service-Token"));
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
        });
        server.start();
        return server;
    }

    private ActivityEventPublisher publisherFor(HttpServer server) {
        var url = "http://127.0.0.1:" + server.getAddress().getPort() + "/api/metrics";
        return new ActivityEventPublisher(
                (ApplicationEventPublisher) event -> { },
                RestClient.builder().build(),
                url,
                "test-shared-token-with-more-than-32-bytes");
    }
}