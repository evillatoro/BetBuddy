package com.betbuddy.chat.chat;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ChatMessageRepository extends JpaRepository<StoredChatMessage, Long> {

    List<StoredChatMessage> findTop50ByGameIdOrderByCreatedAtDesc(String gameId);
}
