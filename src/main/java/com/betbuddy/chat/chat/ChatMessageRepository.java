package com.betbuddy.chat.chat;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;

import java.time.Instant;
import java.util.List;

public interface ChatMessageRepository extends JpaRepository<StoredChatMessage, Long> {

    List<StoredChatMessage> findTop50ByGameIdOrderByCreatedAtDesc(String gameId);

    /** Retention cleanup; returns how many rows were deleted. */
    @Modifying
    long deleteByCreatedAtBefore(Instant cutoff);
}
