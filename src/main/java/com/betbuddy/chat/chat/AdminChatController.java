package com.betbuddy.chat.chat;

import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * DELETE /api/admin/games/{roomId}/chat
 * Protected by HTTP Basic (ADMIN_USERNAME / ADMIN_PASSWORD), see AdminSecurityConfig.
 * roomId is the chat room key: gameId for college, league-gameId otherwise.
 */
@RestController
@RequestMapping("/api/admin")
public class AdminChatController {

    private final ChatMessageRepository repository;

    public AdminChatController(ChatMessageRepository repository) {
        this.repository = repository;
    }

    @DeleteMapping("/games/{roomId}/chat")
    @Transactional
    public ResponseEntity<Map<String, Object>> clearChat(@PathVariable String roomId) {
        long deleted = repository.deleteByGameId(roomId);
        return ResponseEntity.ok(Map.of("roomId", roomId, "deleted", deleted));
    }
}
