package com.betbuddy.chat.chat;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import org.springframework.web.bind.annotation.RequestParam;

import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;
import java.util.List;

/**
 * Recent chat history for one game, oldest first, so a late joiner
 * sees the last 50 messages when they open the room.
 *   GET /api/espn-data/games/{gameId}/chat/history
 */
@RestController
@RequestMapping("/api/espn-data")
public class ChatHistoryController {

    private final ChatMessageRepository repository;

    public ChatHistoryController(ChatMessageRepository repository) {
        this.repository = repository;
    }

    public record HistoryMessage(Long id, String gameId, String username,
                                 String text, String sentAt) {
    }

    @GetMapping("/games/{gameId}/chat/history")
    public List<HistoryMessage> history(@PathVariable String gameId) {
        return repository.findTop50ByGameIdOrderByCreatedAtDesc(gameId).stream()
                .sorted(Comparator.comparing(StoredChatMessage::getCreatedAt))
                .map(m -> new HistoryMessage(
                        m.getId(), m.getGameId(), m.getUsername(), m.getText(),
                        m.getCreatedAt().toString()))
                .toList();
    }

    /** GET /api/espn-data/chat/counts?ids=room1,room2 */
    @GetMapping("/chat/counts")
    public Map<String, Long> counts(@RequestParam List<String> ids) {
        Map<String, Long> result = new HashMap<>();
        if (ids.isEmpty()) {
            return result;
        }
        for (Object[] row : repository.countByGameIds(ids)) {
            result.put((String) row[0], (Long) row[1]);
        }
        return result;
    }
}
