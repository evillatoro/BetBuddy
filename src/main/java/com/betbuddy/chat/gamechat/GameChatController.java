package com.betbuddy.chat.gamechat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.stereotype.Controller;

import java.time.Instant;

/**
 * One chatroom per game. The ESPN event id is the room key:
 * clients send to /app/games/{gameId}/chat and everyone subscribed
 * to /topic/games/{gameId} receives the message. Rooms are created
 * implicitly by subscribing — there's nothing to set up per game.
 */
@Controller
public class GameChatController {

    private static final Logger log = LoggerFactory.getLogger(GameChatController.class);

    public record ChatMessageRequest(String username, String text) {
    }

    // sentAt is a String, not an Instant: it avoids depending on the
    // message converter having a Java-time module registered, which
    // can otherwise fail serialization and drop the broadcast.
    public record ChatMessage(String gameId, String username, String text, String sentAt) {
    }

    @MessageMapping("/games/{gameId}/chat")
    @SendTo("/topic/games/{gameId}")
    public ChatMessage chat(@DestinationVariable String gameId,
                            @Payload ChatMessageRequest request) {
        log.info("Chat message received for game {}: {}", gameId, request);
        if (request == null || request.text() == null || request.text().isBlank()) {
            return null; // returning null broadcasts nothing
        }
        String username = (request.username() == null || request.username().isBlank())
                ? "Guest"
                : request.username().strip();
        String text = request.text().strip();
        if (text.length() > 500) {
            text = text.substring(0, 500);
        }
        return new ChatMessage(gameId, username, text, Instant.now().toString());
    }
}
