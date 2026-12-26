package pingai.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;

// Off for the one-shot erasure runs (no job may touch a restored database) and in tests, where jobs raced test setup.
@Configuration
@Profile("!erasure-replay & !erasure-backfill")
@ConditionalOnProperty(name = "scheduling.enabled", matchIfMissing = true)
@EnableScheduling
class SchedulingConfig {}
