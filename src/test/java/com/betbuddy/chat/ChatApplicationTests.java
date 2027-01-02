package com.betbuddy.chat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

// BUDDY_ENABLED=false: Buddy's @Scheduled job must not register in
// tests (its scheduler thread kept the Surefire forked JVM from
// exiting after the suite finished).
@SpringBootTest
@TestPropertySource(properties = "BUDDY_ENABLED=false")
class ChatApplicationTests {

	@Test
	void contextLoads() {
	}

}
