package pingai.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;

// Off for the one-shot erasure runs, so no job touches a restored database before it is replayed or runs next to a backfill.
// Off in tests too, where a job firing a minute into the shared context raced the rows a test was setting up.
@Configuration
@Profile("!erasure-replay & !erasure-backfill")
@ConditionalOnProperty(name = "scheduling.enabled", matchIfMissing = true)
@EnableScheduling
class SchedulingConfig {}
