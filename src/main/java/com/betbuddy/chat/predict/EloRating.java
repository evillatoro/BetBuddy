package com.betbuddy.chat.predict;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;

/** One team's persisted Elo rating, so restarts start warm. */
@Entity
@Table(name = "elo_ratings",
        indexes = @Index(name = "idx_elo_league", columnList = "league"))
public class EloRating {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String league;

    @Column(nullable = false, length = 120)
    private String team;

    @Column(nullable = false)
    private double rating;

    @Column(nullable = false)
    private int games;

    @Column(nullable = false)
    private Instant builtAt;

    /** Model math version; stale versions force full rebuild. */
    private int modelVersion;

    protected EloRating() {
    }

    public EloRating(String league, String team, double rating,
                     int games, Instant builtAt) {
        this.league = league;
        this.team = team;
        this.rating = rating;
        this.games = games;
        this.builtAt = builtAt;
        this.modelVersion = EloService.MODEL_VERSION;
    }

    public String getLeague() {
        return league;
    }

    public String getTeam() {
        return team;
    }

    public double getRating() {
        return rating;
    }

    public int getGames() {
        return games;
    }

    public Instant getBuiltAt() {
        return builtAt;
    }

    public int getModelVersion() {
        return modelVersion;
    }
}
