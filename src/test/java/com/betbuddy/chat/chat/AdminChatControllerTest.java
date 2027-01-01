package com.betbuddy.chat.chat;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminChatControllerTest {

    @Test
    void clearsRoomWithCorrectToken() {
        ChatMessageRepository repo = mock(ChatMessageRepository.class);
        when(repo.deleteByGameId("401")).thenReturn(5L);
        var response = new AdminChatController(repo, "secret").clearChat("401", "secret");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("deleted", 5L);
    }

    @Test
    void rejectsWrongToken() {
        ChatMessageRepository repo = mock(ChatMessageRepository.class);
        var response = new AdminChatController(repo, "secret").clearChat("401", "nope");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(repo, never()).deleteByGameId("401");
    }

    @Test
    void disabledWhenNoTokenConfigured() {
        ChatMessageRepository repo = mock(ChatMessageRepository.class);
        var response = new AdminChatController(repo, "").clearChat("401", "secret");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }
}
