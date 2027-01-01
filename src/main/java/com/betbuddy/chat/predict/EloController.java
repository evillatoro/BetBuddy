package com.betbuddy.chat.predict;

import com.betbuddy.chat.league.League;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Elo ratings for the Predict drawer. */
@RestController
@RequestMapping("/api/espn-data")
public class EloController {

    private final EloService elo;

    public EloController(EloService elo) {
        this.elo = elo;
    }

    public record GameElo(String homeTeam, String awayTeam,
                          double homeRating, double awayRating,
                          double edge, double homeWinProbability,
                          int homeGames, int awayGames) {
    }

    /**
     * GET /api/espn-data/elo?league=la-liga&home=Barcelona&away=Espanyol
     * edge is home rating minus away rating (home advantage excluded;
     * the drawer models that as its own factor).
     */
    @GetMapping("/elo")
    public GameElo gameElo(
            @RequestParam(defaultValue = "college-football") String league,
            @RequestParam String home,
            @RequestParam String away) {
        League parsed = League.fromId(league);
        double homeRating = elo.rating(parsed, home);
        double awayRating = elo.rating(parsed, away);
        return new GameElo(home, away, homeRating, awayRating,
                homeRating - awayRating,
                EloCalculator.homeWinProbability(homeRating, awayRating),
                elo.gamesCounted(parsed, home),
                elo.gamesCounted(parsed, away));
    }
}
