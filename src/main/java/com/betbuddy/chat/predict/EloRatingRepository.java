package com.betbuddy.chat.predict;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

public interface EloRatingRepository
        extends JpaRepository<EloRating, Long> {

    List<EloRating> findByLeague(String league);

    @Transactional
    void deleteByLeague(String league);
}
