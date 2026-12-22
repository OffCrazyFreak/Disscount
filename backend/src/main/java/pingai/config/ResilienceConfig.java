package pingai.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.resilience.annotation.EnableResilientMethods;

/** Turns on @ConcurrencyLimit, which caps the price pages a scraper burst can run at once. */
@Configuration
@EnableResilientMethods
class ResilienceConfig {
}
