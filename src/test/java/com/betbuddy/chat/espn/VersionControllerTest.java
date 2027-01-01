package com.betbuddy.chat.espn;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class VersionControllerTest {

    @Test
    void returnsInjectedCommit() {
        VersionController controller = new VersionController("abc123");
        assertEquals("abc123", controller.version().commit());
        assertEquals("betbuddy", controller.version().service());
    }
}
