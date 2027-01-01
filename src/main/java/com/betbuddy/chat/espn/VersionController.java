package com.betbuddy.chat.espn;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Reports which build is serving, so deploys can be verified by
 * polling the live site. Render injects RENDER_GIT_COMMIT on every
 * deploy; locally it falls back to "local".
 */
@RestController
@RequestMapping("/api/espn-data")
public class VersionController {

    private final String commit;

    public VersionController(
            @Value("${RENDER_GIT_COMMIT:local}") String commit) {
        this.commit = commit;
    }

    public record Version(String commit, String service) {
    }

    @GetMapping("/version")
    public Version version() {
        return new Version(commit, "betbuddy");
    }
}
