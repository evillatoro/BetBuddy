package com.betbuddy.chat.collegefootball;

import com.betbuddy.chat.gamechat.GameSchedule;

import java.time.LocalDate;
import java.util.List;

/** The next date (from a given start) that has games, and those games. */
public record NextGames(LocalDate date, List<GameSchedule> games) {
}