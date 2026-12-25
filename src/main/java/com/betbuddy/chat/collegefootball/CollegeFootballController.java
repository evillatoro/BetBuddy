package com.betbuddy.chat.collegefootball;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/college-football")
public class CollegeFootballController {

    private final EspnCollegeFootballClient client;

    public CollegeFootballController(EspnCollegeFootballClient client) {
        this.client = client;
    }

    /**
     * Example:
     *   GET /api/college-football/schedule?date=2026-09-05
     *   GET /api/college-football/schedule?date=2026-09-05&groups=80   (FBS only)
     */
    @GetMapping("/schedule")
    public List<GameSchedule> schedule(
            @RequestParam(defaultValue = "2026-12-29") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(defaultValue = "90") int groups) {
        return client.getGamesOn(date, groups);
    }
}
