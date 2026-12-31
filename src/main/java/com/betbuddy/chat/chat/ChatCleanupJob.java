package com.betbuddy.chat.chat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Deletes chat messages older than 72 hours, once a day.
 *
 * Game chat has little value after the game: most messages are sent
 * before/during play, so a 72-hour message-age window keeps roughly
 * 48 hours of post-game conversation without needing to know each
 * game's final-whistle time. Requires @EnableScheduling on the main
 * application class.
 */
@Component
public class ChatCleanupJob {

    private static final Logger log = LoggerFactory.getLogger(ChatCleanupJob.class);

    static final Duration RETENTION = Duration.ofHours(72);

    private final ChatMessageRepository repository;

    public ChatCleanupJob(ChatMessageRepository repository) {
        this.repository = repository;
    }

    /** Daily at 04:00 server time (quiet hours; UTC on Render). */
    @Scheduled(cron = "0 0 4 * * *")
    @Transactional
    public void deleteOldMessages() {
        Instant cutoff = Instant.now().minus(RETENTION);
        long deleted = repository.deleteByCreatedAtBefore(cutoff);
        if (deleted > 0) {
            log.info("Chat cleanup: deleted {} message(s) older than {}",
                    deleted, cutoff);
        }
    }
}
