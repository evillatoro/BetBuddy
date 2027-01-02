package com.betbuddy.chat.chat;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ChatMessageRepository extends JpaRepository<StoredChatMessage, Long> {

    List<StoredChatMessage> findTop50ByGameIdOrderByCreatedAtDesc(String gameId);

    /** Message counts per room, for Reddit-style card badges. */
    @Query("select m.gameId, count(m) from StoredChatMessage m "
            + "where m.gameId in :gameIds group by m.gameId")
    List<Object[]> countByGameIds(@Param("gameIds") List<String> gameIds);

    /** Admin clear of one room; returns how many rows were deleted. */
    @Modifying
    long deleteByGameId(String gameId);

    /** Retention cleanup; returns how many rows were deleted. */
    @Modifying
    long deleteByCreatedAtBefore(Instant cutoff);

    /** Buddy idempotency: has Buddy already posted a scenario here? */
    boolean existsByGameIdAndUsernameAndTextStartingWith(
            String gameId, String username, String textPrefix);

    /** Buddy daily-cap counting: its scenario posts since a cutoff. */
    List<StoredChatMessage> findByUsernameAndTextStartingWithAndCreatedAtAfter(
            String username, String textPrefix, Instant after);
}
