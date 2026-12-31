package com.betbuddy.chat.chat;

import com.betbuddy.chat.chat.ChatMessageRepository;
import com.betbuddy.chat.chat.StoredChatMessage;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.List;

/**
 * Recent chat history for one game, oldest first, so a late joiner
 * sees the last 50 messages when they open the room.
 *   GET /api/college-football/games/{gameId}/chat/history
 */
@RestController
@RequestMapping("/api/college-football")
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
}
