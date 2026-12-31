package com.betbuddy.chat.chat;

import jakarta.persistence.*;

import java.time.Instant;

/**
 * A persisted chat message. One row per message; the index makes
 * "last N messages for this game" a fast lookup.
 */
@Entity
@Table(name = "chat_messages",
        indexes = @Index(columnList = "game_id, created_at"))
public class StoredChatMessage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "game_id", nullable = false)
    private String gameId;

    @Column(nullable = false, length = 30)
    private String username;

    @Column(nullable = false, length = 500)
    private String text;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected StoredChatMessage() {
        // JPA
    }

    public StoredChatMessage(String gameId, String username, String text, Instant createdAt) {
        this.gameId = gameId;
        this.username = username;
        this.text = text;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getGameId() {
        return gameId;
    }

    public String getUsername() {
        return username;
    }

    public String getText() {
        return text;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
