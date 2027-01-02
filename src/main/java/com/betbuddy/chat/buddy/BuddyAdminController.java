package com.betbuddy.chat.buddy;

import com.betbuddy.chat.league.League;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

/**
 * POST /api/admin/buddy/post?league=college-football
 * Protected by HTTP Basic (ADMIN_USERNAME / ADMIN_PASSWORD), see
 * AdminSecurityConfig. Forces Buddy's featured-room scenario now,
 * skipping the 2h window and daily cap (launch day, demos) but
 * never the once-per-game rule. Returns what happened and why.
 */
@RestController
@RequestMapping("/api/admin")
public class BuddyAdminController {

    private final BuddyService buddy;

    public BuddyAdminController(BuddyService buddy) {
        this.buddy = buddy;
    }

    @PostMapping("/buddy/post")
    public Map<String, Object> postBuddy(
            @RequestParam(defaultValue = "college-football") String league) {
        BuddyService.BuddyResult result =
                buddy.maybePost(League.fromId(league), Instant.now(), true);
        return Map.of(
                "posted", result.posted(),
                "league", result.league(),
                "gameId", result.gameId() == null ? "" : result.gameId(),
                "roomId", result.roomId() == null ? "" : result.roomId(),
                "reason", result.reason());
    }
}
