package com.betbuddy.chat.gamechat;

import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;
import org.springframework.web.socket.messaging.SessionUnsubscribeEvent;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Live headcount for each game chatroom, broadcast to
 * /topic/games/{gameId}/presence whenever someone joins or leaves.
 *
 * Two traps this handles:
 * - An UNSUBSCRIBE frame carries only a subscription id, no
 *   destination, so subscriptions are remembered by
 *   sessionId + subscriptionId when they start.
 * - A closed tab usually sends no UNSUBSCRIBE at all, so disconnects
 *   clean up every subscription that session held. Without that, the
 *   count only ever goes up.
 *
 * Counts are per server instance, like the in-memory broker itself.
 */
@Component
public class GameChatPresence {

    public record Presence(String gameId, int count) {
    }

    private static final String ROOM_PREFIX = "/topic/games/";
    private static final String PRESENCE_SUFFIX = "/presence";

    private final SimpMessagingTemplate messaging;

    // "sessionId\nsubscriptionId" -> gameId, for chatroom subscriptions.
    private final Map<String, String> roomBySubscription = new HashMap<>();
    // gameId -> session ids currently in that room.
    private final Map<String, Set<String>> sessionsByGame = new HashMap<>();

    public GameChatPresence(SimpMessagingTemplate messaging) {
        this.messaging = messaging;
    }

    @EventListener
    public void onSubscribe(SessionSubscribeEvent event) {
        SimpMessageHeaderAccessor headers =
                SimpMessageHeaderAccessor.wrap(event.getMessage());
        String gameId = gameIdFrom(headers.getDestination());
        if (gameId == null) {
            return;
        }
        if (headers.getDestination().endsWith(PRESENCE_SUFFIX)) {
            // Someone just started listening for the count: send the
            // current one so they don't wait for the next join/leave.
            broadcast(gameId);
            return;
        }
        synchronized (this) {
            roomBySubscription.put(
                    key(headers.getSessionId(), headers.getSubscriptionId()), gameId);
            sessionsByGame.computeIfAbsent(gameId, id -> new HashSet<>())
                    .add(headers.getSessionId());
        }
        broadcast(gameId);
    }

    @EventListener
    public void onUnsubscribe(SessionUnsubscribeEvent event) {
        SimpMessageHeaderAccessor headers =
                SimpMessageHeaderAccessor.wrap(event.getMessage());
        String gameId;
        synchronized (this) {
            gameId = roomBySubscription.remove(
                    key(headers.getSessionId(), headers.getSubscriptionId()));
            if (gameId != null) {
                removeSession(gameId, headers.getSessionId());
            }
        }
        if (gameId != null) {
            broadcast(gameId);
        }
    }

    @EventListener
    public void onDisconnect(SessionDisconnectEvent event) {
        Set<String> affectedGames = new HashSet<>();
        synchronized (this) {
            roomBySubscription.entrySet().removeIf(entry -> {
                if (entry.getKey().startsWith(event.getSessionId() + "\n")) {
                    affectedGames.add(entry.getValue());
                    return true;
                }
                return false;
            });
            affectedGames.forEach(gameId -> removeSession(gameId, event.getSessionId()));
        }
        affectedGames.forEach(this::broadcast);
    }

    private void removeSession(String gameId, String sessionId) {
        Set<String> sessions = sessionsByGame.get(gameId);
        if (sessions != null) {
            sessions.remove(sessionId);
            if (sessions.isEmpty()) {
                sessionsByGame.remove(gameId);
            }
        }
    }

    private void broadcast(String gameId) {
        int count;
        synchronized (this) {
            count = sessionsByGame.getOrDefault(gameId, Set.of()).size();
        }
        messaging.convertAndSend(
                ROOM_PREFIX + gameId + PRESENCE_SUFFIX,
                new Presence(gameId, count));
    }

    // "/topic/games/401628334" and ".../presence" -> "401628334";
    // anything else -> null.
    private String gameIdFrom(String destination) {
        if (destination == null || !destination.startsWith(ROOM_PREFIX)) {
            return null;
        }
        String rest = destination.substring(ROOM_PREFIX.length());
        if (rest.endsWith(PRESENCE_SUFFIX)) {
            rest = rest.substring(0, rest.length() - PRESENCE_SUFFIX.length());
        }
        return rest.isEmpty() || rest.contains("/") ? null : rest;
    }

    private String key(String sessionId, String subscriptionId) {
        return sessionId + "\n" + subscriptionId;
    }
}
