package com.betbuddy.chat.chat;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;

/**
 * DELETE /api/admin/games/{roomId}/chat
 * Header: X-Admin-Token matching ADMIN_TOKEN env var.
 * roomId is the chat room key: gameId for college, league-gameId otherwise.
 */
@RestController
@RequestMapping("/api/admin")
public class AdminChatController {

    private final ChatMessageRepository repository;
    private final String adminToken;

    public AdminChatController(ChatMessageRepository repository,
                               @Value("${ADMIN_TOKEN:}") String adminToken) {
        this.repository = repository;
        this.adminToken = adminToken;
    }

    @DeleteMapping("/games/{roomId}/chat")
    @Transactional
    public ResponseEntity<Map<String, Object>> clearChat(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Admin-Token", required = false) String token) {
        if (adminToken == null || adminToken.isBlank()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "ADMIN_TOKEN not configured"));
        }
        if (token == null || !MessageDigest.isEqual(
                adminToken.getBytes(StandardCharsets.UTF_8),
                token.getBytes(StandardCharsets.UTF_8))) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "unauthorized"));
        }
        long deleted = repository.deleteByGameId(roomId);
        return ResponseEntity.ok(Map.of("roomId", roomId, "deleted", deleted));
    }
}
