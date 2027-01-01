package com.betbuddy.chat.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;

/**
 * HTTP Basic for admin endpoints and Swagger UI.
 * Credentials from ADMIN_USERNAME / ADMIN_PASSWORD env vars.
 * Everything else stays public.
 */
@Configuration
public class AdminSecurityConfig {

    @Bean
    SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/admin/**", "/swagger-ui/**",
                                "/swagger-ui.html", "/v3/api-docs/**")
                        .hasRole("ADMIN")
                        .anyRequest().permitAll())
                .httpBasic(Customizer.withDefaults())
                .build();
    }

    @Bean
    UserDetailsService users(@Value("${ADMIN_USERNAME:admin}") String username,
                             @Value("${ADMIN_PASSWORD:}") String password,
                             PasswordEncoder encoder) {
        // Empty password = nobody can log in until env var is set.
        String effective = (password == null || password.isBlank())
                ? java.util.UUID.randomUUID().toString() : password;
        return new InMemoryUserDetailsManager(User.withUsername(username)
                .password(encoder.encode(effective))
                .roles("ADMIN")
                .build());
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
