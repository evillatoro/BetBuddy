package com.betbuddy.chat.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.concurrent.CustomizableThreadFactory;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/**
 * Scheduler with daemon threads.
 *
 * Spring Boot's auto-configured ThreadPoolTaskScheduler uses
 * non-daemon threads. With Buddy's periodic @Scheduled job added
 * (on top of Elo refresh + chat cleanup), the Surefire forked JVM
 * finished the tests but could not exit: "Surefire is going to
 * kill self fork JVM. The exit has elapsed 30 seconds after
 * System.exit(0)." Daemon scheduler threads never block JVM exit,
 * in tests or in production shutdown; periodic jobs are
 * restart-safe (Buddy is once-per-game in the DB, Elo refresh and
 * cleanup are idempotent), so nothing needs to drain on shutdown.
 */
@Configuration
public class SchedulingConfig {

    @Bean
    public TaskScheduler taskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        CustomizableThreadFactory threadFactory =
                new CustomizableThreadFactory("scheduling-");
        threadFactory.setDaemon(true);
        scheduler.setThreadFactory(threadFactory);
        scheduler.setRemoveOnCancelPolicy(true);
        scheduler.setWaitForTasksToCompleteOnShutdown(false);
        scheduler.setAwaitTerminationSeconds(5);
        return scheduler;
    }
}
