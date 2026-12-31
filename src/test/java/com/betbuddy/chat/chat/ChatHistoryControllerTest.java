package com.betbuddy.chat.chat;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ChatHistoryControllerTest {

    @Test
    void returnsNewestFiftyOldestFirst() {
        ChatMessageRepository repository = mock(ChatMessageRepository.class);
        Instant t1 = Instant.parse("2027-01-01T21:00:00Z");
        Instant t2 = Instant.parse("2027-01-01T21:01:00Z");
        // Repository returns newest first; controller flips to oldest first.
        when(repository.findTop50ByGameIdOrderByCreatedAtDesc("g1"))
                .thenReturn(List.of(
                        new StoredChatMessage("g1", "eddie", "second", t2),
                        new StoredChatMessage("g1", "eddie", "first", t1)));

        List<ChatHistoryController.HistoryMessage> history =
                new ChatHistoryController(repository).history("g1");

        assertThat(history).extracting(ChatHistoryController.HistoryMessage::text)
                .containsExactly("first", "second");
    }
}
