package com.betbuddy.chat.chat;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AdminChatControllerTest {

    @Test
    void clearsRoomAndReportsCount() {
        ChatMessageRepository repo = mock(ChatMessageRepository.class);
        when(repo.deleteByGameId("401")).thenReturn(5L);
        var response = new AdminChatController(repo).clearChat("401");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("deleted", 5L);
    }
}
