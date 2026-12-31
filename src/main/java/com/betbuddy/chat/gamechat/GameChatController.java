package com.betbuddy.chat.gamechat;

import java.time.Instant;

import com.betbuddy.chat.chat.ChatMessageRepository;
import com.betbuddy.chat.chat.StoredChatMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

/**
 * One chatroom per game. The ESPN event id is the room key:
 * clients send to /app/games/{gameId}/chat and everyone subscribed
 * to /topic/games/{gameId} receives the message. Rooms are created
 * implicitly by subscribing — there's nothing to set up per game.
 */
@Controller
public class GameChatController {

    private static final Logger log = LoggerFactory.getLogger(GameChatController.class);

    private final SimpMessagingTemplate messaging;
    private final ChatMessageRepository repository;

    public GameChatController(SimpMessagingTemplate messaging,
                              ChatMessageRepository repository) {
        this.messaging = messaging;
        this.repository = repository;
    }

    public record ChatMessageRequest(String username, String text) {
    }

    // sentAt is a String, not an Instant: it avoids depending on the
    // message converter having a Java-time module registered, which
    // can otherwise fail serialization and drop the broadcast.
    public record ChatMessage(Long id, String gameId, String username,
                              String text, String sentAt) {
    }

    @MessageMapping("/games/{gameId}/chat")
    public void chat(@DestinationVariable String gameId,
                     @Payload ChatMessageRequest request) {
        log.info("Chat message received for game {}: {}", gameId, request);
        if (request == null || request.text() == null || request.text().isBlank()) {
            return;
        }
        String username = (request.username() == null || request.username().isBlank())
                ? "Guest"
                : request.username().strip();
        if (username.length() > 30) {
            username = username.substring(0, 30);
        }
        String text = request.text().strip();
        if (text.length() > 500) {
            text = text.substring(0, 500);
        }
        // Broadcast explicitly instead of @SendTo, so the destination
        // is built in plain sight and logged — if subscribers still
        // don't receive it, the destination string here vs. the
        // SUBSCRIBE frame in DevTools shows the mismatch directly.
        // Save first, then broadcast with the database id so clients
        // can de-duplicate against the history they loaded on join.
        Instant now = Instant.now();
        StoredChatMessage saved = repository.save(
                new StoredChatMessage(gameId, username, text, now));
        String destination = "/topic/games/" + gameId;
        log.info("Broadcasting chat message to {}", destination);
        messaging.convertAndSend(destination,
                new ChatMessage(saved.getId(), gameId, username, text, now.toString()));
    }
}
