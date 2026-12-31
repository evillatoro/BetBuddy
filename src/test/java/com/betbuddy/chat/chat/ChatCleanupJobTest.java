package com.betbuddy.chat.chat;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ChatCleanupJobTest {

    @Test
    void deletesMessagesOlderThan72Hours() {
        ChatMessageRepository repository = mock(ChatMessageRepository.class);
        when(repository.deleteByCreatedAtBefore(any())).thenReturn(5L);

        new ChatCleanupJob(repository).deleteOldMessages();

        ArgumentCaptor<Instant> cutoff = ArgumentCaptor.forClass(Instant.class);
        verify(repository).deleteByCreatedAtBefore(cutoff.capture());
        assertThat(cutoff.getValue())
                .isCloseTo(Instant.now().minus(Duration.ofHours(72)),
                        within(Duration.ofMinutes(1)));
    }
}
