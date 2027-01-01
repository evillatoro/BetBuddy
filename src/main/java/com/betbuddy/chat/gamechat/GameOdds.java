package com.betbuddy.chat.gamechat;

import com.betbuddy.chat.chat.*;
import com.betbuddy.chat.config.*;
import com.betbuddy.chat.espn.*;
import com.betbuddy.chat.gamechat.*;
import com.betbuddy.chat.league.*;

/** Market odds for one game, from ESPN's pickcenter (usually DraftKings). */
public record GameOdds(String gameId, String provider, String details,
                       Double spread, Double overUnder,
                       Integer homeMoneyline, Integer awayMoneyline,
                       Integer drawMoneyline) {
}
