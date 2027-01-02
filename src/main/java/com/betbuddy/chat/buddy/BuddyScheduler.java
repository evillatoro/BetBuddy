package com.betbuddy.chat.buddy;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Buddy's periodic trigger, as its own bean so the kill switch
 * (BUDDY_ENABLED=false) removes the @Scheduled registration
 * entirely instead of merely no-oping inside the job. Tests set
 * BUDDY_ENABLED=false so no Buddy job is ever scheduled there;
 * the admin manual trigger still works as an explicit override.
 */
@Component
@ConditionalOnProperty(name = "BUDDY_ENABLED", havingValue = "true",
        matchIfMissing = true)
public class BuddyScheduler {

    private final BuddyService buddy;

    public BuddyScheduler(BuddyService buddy) {
        this.buddy = buddy;
    }

    /** Every 15 min: post for any league whose featured game is due. */
    @Scheduled(fixedDelay = 15 * 60 * 1000L, initialDelay = 5 * 60 * 1000L)
    public void scheduledPost() {
        buddy.scheduledPost();
    }
}
