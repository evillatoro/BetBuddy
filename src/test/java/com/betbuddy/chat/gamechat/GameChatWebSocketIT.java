package com.betbuddy.chat.gamechat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.messaging.converter.JacksonJsonMessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.lang.reflect.Type;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Full-stack chat test: boots the real app (real broker config, real
 * Postgres via Testcontainers), connects a STOMP client the way the
 * browser does, sends a message, and asserts the broadcast comes back.
 *
 * This is the test that would have caught the missing
 * registry.enableSimpleBroker("/topic") bug: every class was correct
 * in isolation, only the wiring was wrong.
 *
 * Needs Docker running (Testcontainers). GitHub Actions runners have
 * Docker, so CI works; on your Mac, start Docker Desktop first.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
@TestPropertySource(properties = {
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class GameChatWebSocketIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres =
            new PostgreSQLContainer<>("postgres:17");

    @LocalServerPort
    int port;

    @Test
    void messageSentToRoomIsBroadcastBack() throws Exception {
        WebSocketStompClient stomp = new WebSocketStompClient(
                new StandardWebSocketClient());
        stomp.setMessageConverter(new JacksonJsonMessageConverter());

        BlockingQueue<Map<String, Object>> received =
                new LinkedBlockingQueue<>();

        StompSession session = stomp
                .connectAsync("ws://localhost:" + port + "/ws",
                        new StompSessionHandlerAdapter() {})
                .get(10, TimeUnit.SECONDS);

        session.subscribe("/topic/games/test-room", new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return Map.class;
            }

            @Override
            @SuppressWarnings("unchecked")
            public void handleFrame(StompHeaders headers, Object payload) {
                received.add((Map<String, Object>) payload);
            }
        });

        // Give the subscription a moment to register with the broker.
        Thread.sleep(500);

        StompHeaders headers = new StompHeaders();
        headers.setDestination("/app/games/test-room/chat");
        headers.setContentType(
                org.springframework.http.MediaType.APPLICATION_JSON);
        session.send(headers, Map.of(
                "username", "eddie",
                "text", "hello from the integration test"));

        Map<String, Object> message = received.poll(10, TimeUnit.SECONDS);
        assertThat(message)
                .as("broadcast should arrive within 10s; if this times "
                        + "out, check enableSimpleBroker(\"/topic\") and "
                        + "that GameChatController is component-scanned")
                .isNotNull();
        assertThat(message.get("username")).isEqualTo("eddie");
        assertThat(message.get("text"))
                .isEqualTo("hello from the integration test");
        assertThat(message.get("id"))
                .as("message should be persisted before broadcast")
                .isNotNull();

        session.disconnect();
    }
}
