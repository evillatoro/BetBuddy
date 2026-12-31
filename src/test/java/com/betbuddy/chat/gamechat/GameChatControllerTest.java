package com.betbuddy.chat.gamechat;

import com.betbuddy.chat.chat.ChatMessageRepository;
import com.betbuddy.chat.chat.StoredChatMessage;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GameChatControllerTest {

    private final SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    private final ChatMessageRepository repository = mock(ChatMessageRepository.class);
    private final GameChatController controller =
            new GameChatController(messaging, repository);

    @Test
    void savesThenBroadcastsToGameTopic() {
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        controller.chat("401874429",
                new GameChatController.ChatMessageRequest("eddie", "go Dawgs"));

        ArgumentCaptor<Object> payload = ArgumentCaptor.forClass(Object.class);
        verify(messaging).convertAndSend(eq("/topic/games/401874429"), payload.capture());
        GameChatController.ChatMessage message =
                (GameChatController.ChatMessage) payload.getValue();
        assertThat(message.username()).isEqualTo("eddie");
        assertThat(message.text()).isEqualTo("go Dawgs");
    }

    @Test
    void blankTextIsDropped() {
        controller.chat("1", new GameChatController.ChatMessageRequest("eddie", "  "));
        verify(repository, never()).save(any());
        verify(messaging, never()).convertAndSend(any(String.class), any(Object.class));
    }

    @Test
    void blankUsernameBecomesGuestAndLongTextIsTruncated() {
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        controller.chat("1", new GameChatController.ChatMessageRequest(
                "", "x".repeat(600)));

        ArgumentCaptor<StoredChatMessage> saved =
                ArgumentCaptor.forClass(StoredChatMessage.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getUsername()).isEqualTo("Guest");
        assertThat(saved.getValue().getText()).hasSize(500);
    }
}
