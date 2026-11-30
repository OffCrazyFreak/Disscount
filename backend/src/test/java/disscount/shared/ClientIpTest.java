package disscount.shared;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

class ClientIpTest {

    private static final String CLOUDFLARE_EDGE = "172.70.1.2";
    private static final String VISITOR = "93.140.10.20";
    private static final String DIRECT_CALLER = "198.51.100.7";

    private static MockHttpServletRequest request(String forwardedFor, String connectingIp) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.1.5");
        if (forwardedFor != null) request.addHeader("X-Forwarded-For", forwardedFor);
        if (connectingIp != null) request.addHeader("CF-Connecting-IP", connectingIp);
        return request;
    }

    @Test
    void takesTheCloudflareHeaderWhenTraefiksPeerIsACloudflareEdge() {
        assertThat(ClientIp.resolve(request(VISITOR + ", " + CLOUDFLARE_EDGE, VISITOR))).isEqualTo(VISITOR);
    }

    @Test
    void acceptsAnIpv6CloudflareEdge() {
        assertThat(ClientIp.resolve(request("2606:4700:10::1", VISITOR))).isEqualTo(VISITOR);
    }

    @Test
    void ignoresAForgedHeaderFromACallerThatBypassedCloudflare() {
        assertThat(ClientIp.resolve(request(DIRECT_CALLER, "203.0.113.99"))).isEqualTo(DIRECT_CALLER);
    }

    @Test
    void ignoresASpoofedCloudflareHopLeftOfTheRealPeer() {
        assertThat(ClientIp.resolve(request(CLOUDFLARE_EDGE + ", " + DIRECT_CALLER, "203.0.113.99")))
                .isEqualTo(DIRECT_CALLER);
    }

    @Test
    void takesTheCloudflareHeaderOverAForgedChainSentThroughCloudflare() {
        String forgedChain = "203.0.113.99, 10.0.0.1, " + CLOUDFLARE_EDGE;

        assertThat(ClientIp.resolve(request(forgedChain, VISITOR))).isEqualTo(VISITOR);
    }

    @Test
    void ignoresXRealIp() {
        MockHttpServletRequest direct = request(DIRECT_CALLER, null);
        direct.addHeader("X-Real-IP", "203.0.113.99");
        MockHttpServletRequest throughCloudflare = request(CLOUDFLARE_EDGE, VISITOR);
        throughCloudflare.addHeader("X-Real-IP", "203.0.113.99");

        assertThat(ClientIp.resolve(direct)).isEqualTo(DIRECT_CALLER);
        assertThat(ClientIp.resolve(throughCloudflare)).isEqualTo(VISITOR);
    }

    // The backend proxy joins repeated headers into one line, the way Headers.get does.
    @Test
    void fallsBackToTheCloudflarePeerWhenTheCloudflareHeaderJoinsTwoAddresses() {
        assertThat(ClientIp.resolve(request(CLOUDFLARE_EDGE, "203.0.113.99, " + VISITOR)))
                .isEqualTo(CLOUDFLARE_EDGE);
    }

    @Test
    void readsThePeerFromTheLastForwardedForLine() {
        MockHttpServletRequest request = request(null, "203.0.113.99");
        request.addHeader("X-Forwarded-For", CLOUDFLARE_EDGE);
        request.addHeader("X-Forwarded-For", DIRECT_CALLER);

        assertThat(ClientIp.resolve(request)).isEqualTo(DIRECT_CALLER);
    }

    @Test
    void fallsBackToTheCloudflarePeerWhenTheCloudflareHeaderArrivesOnTwoLines() {
        MockHttpServletRequest request = request(CLOUDFLARE_EDGE, null);
        request.addHeader("CF-Connecting-IP", "203.0.113.99");
        request.addHeader("CF-Connecting-IP", VISITOR);

        assertThat(ClientIp.resolve(request)).isEqualTo(CLOUDFLARE_EDGE);
    }

    @Test
    void neverResolvesAHostName() {
        assertThat(ClientIp.resolve(request(CLOUDFLARE_EDGE, "example.com"))).isEqualTo(CLOUDFLARE_EDGE);
        assertThat(ClientIp.resolve(request("example.com", VISITOR))).isEqualTo("10.0.1.5");
    }

    @Test
    void fallsBackToThePeerWithoutForwardedHeaders() {
        assertThat(ClientIp.resolve(request(null, VISITOR))).isEqualTo("10.0.1.5");
    }
}
