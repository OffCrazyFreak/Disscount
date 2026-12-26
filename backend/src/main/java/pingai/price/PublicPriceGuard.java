package pingai.price;

import java.time.Clock;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import pingai.shared.ClientIp;
import pingai.shared.FixedWindowLimiter;

/** Price reads that visitors send straight to the API address get the limit the web app's own price routes have. */
@Configuration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class PublicPriceGuard implements WebMvcConfigurer {

    static final int MAX_PER_MINUTE = 300;

    @Bean
    FixedWindowLimiter publicPriceLimiter() {
        return new FixedWindowLimiter(MAX_PER_MINUTE, 60_000, "error.prices.busy", Clock.systemUTC());
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new PerVisitorLimit(publicPriceLimiter())).addPathPatterns("/v1/**");
    }

    private record PerVisitorLimit(FixedWindowLimiter limiter) implements HandlerInterceptor {

        // Our own web server renders pages for everyone from one address, so its calls are never counted.
        @Override
        public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
            if (ClientIp.isFromOutside(request)) limiter.check(ClientIp.network(ClientIp.resolve(request)));

            return true;
        }
    }
}
