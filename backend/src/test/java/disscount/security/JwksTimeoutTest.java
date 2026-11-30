package disscount.security;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

import java.net.InetSocketAddress;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** A key server that accepts the connection and never answers fails the request after the JWKS timeout. */
class JwksTimeoutTest {

    private static final String ISSUER = "http://localhost:3000";

    private final CountDownLatch release = new CountDownLatch(1);
    private HttpServer hanging;

    @AfterEach
    void stopServer() {
        release.countDown();
        if (hanging != null) hanging.stop(0);
    }

    @Test
    void aHangingKeyServerFailsTheTokenWithinTheTimeout() throws Exception {
        hanging = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        hanging.createContext("/api/auth/jwks", exchange -> {
            try {
                release.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            exchange.close();
        });
        hanging.start();

        String jwksUri = "http://127.0.0.1:" + hanging.getAddress().getPort() + "/api/auth/jwks";
        JwtDecoder decoder = new SecurityConfig(null, null)
                .jwtDecoder(new JwkSetProperties(URI.create(jwksUri)), new BetterAuthProperties(URI.create(ISSUER)));
        String token = signedToken();

        long started = System.nanoTime();
        assertThatThrownBy(() -> decoder.decode(token)).isInstanceOf(JwtException.class);
        Duration took = Duration.ofNanos(System.nanoTime() - started);

        assertThat(took).isGreaterThanOrEqualTo(SecurityConfig.JWKS_TIMEOUT.minusMillis(200));
        assertThat(took).isLessThan(SecurityConfig.JWKS_TIMEOUT.multipliedBy(3));
    }

    private static String signedToken() throws Exception {
        ECKey key = new ECKeyGenerator(Curve.P_256).keyID("better-auth").generate();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject(UUID.randomUUID().toString())
                .issuer(ISSUER)
                .audience(ISSUER)
                .issueTime(new Date())
                .expirationTime(Date.from(Instant.now().plusSeconds(900)))
                .build();

        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(key.getKeyID()).build(), claims);
        jwt.sign(new ECDSASigner(key));
        return jwt.serialize();
    }
}
