package pingai.push.email;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import pingai.user.User;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@MigratedPostgres
class EmailLinkEndpointTest extends FullStackTest {

    private static final String LINK = "email-link";

    @Autowired JdbcTemplate jdbc;

    private User ana;

    @BeforeEach
    void setUp() {
        ana = newUser("ana");
    }

    @Test
    void checksTheCurrentChoiceOnlyForTheEmailSender() throws Exception {
        String path = "/api/email/link/enabled";
        send(get(path), null).andExpect(status().isForbidden());
        send(get(path), LINK).andExpect(jsonPath("$").value(false));
        turn(ana.getId(), true, "EMAIL_LINK").andExpect(status().isOk());
        send(get(path), LINK).andExpect(jsonPath("$").value(true));
        turn(ana.getId(), false, "EMAIL_LINK").andExpect(status().isOk());
        send(get(path), LINK).andExpect(jsonPath("$").value(false));
        mvc.perform(get(path).with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()).claim("purpose", LINK))))
                .andExpect(jsonPath("$").value(false));
    }

    @Test
    void theLinkTurnsItOffOnceAndTheUndoTurnsItOnAgain() throws Exception {
        jdbc.update("insert into app.alert_settings (user_id, push_on, push_hour, email_on) values (?, true, 18, true)", ana.getId());

        turn(ana.getId(), false, "EMAIL_LINK").andExpect(jsonPath("$.wasChanged").value(true));
        turn(ana.getId(), false, "EMAIL_LINK").andExpect(jsonPath("$.wasChanged").value(false));
        turn(ana.getId(), true, "EMAIL_LINK").andExpect(jsonPath("$.wasChanged").value(true));

        assertThat(settings()).containsEntry("email_on", true).containsEntry("push_on", true).containsEntry("push_hour", 18);
        assertThat(choices()).extracting(choice -> choice.get("turned_on")).containsExactly(false, true);
        assertThat(choices()).allSatisfy(choice ->
                assertThat(choice).containsEntry("channel", "EMAIL").containsEntry("source", "EMAIL_LINK"));
    }

    @Test
    void aBounceTurnsItOffAndNeverOn() throws Exception {
        jdbc.update("insert into app.alert_settings (user_id, push_hour, email_on) values (?, 12, true)", ana.getId());

        turn(ana.getId(), true, "BOUNCE").andExpect(status().isBadRequest());
        turn(ana.getId(), false, "BOUNCE").andExpect(jsonPath("$.wasChanged").value(true));

        assertThat(settings()).containsEntry("email_on", false);
    }

    @Test
    void someoneWhoNeverChoseAndADeletedAccountLeaveNoTrace() throws Exception {
        turn(ana.getId(), false, "EMAIL_LINK").andExpect(jsonPath("$.wasChanged").value(false));
        turn(UUID.randomUUID(), false, "EMAIL_LINK").andExpect(jsonPath("$.wasChanged").value(false));

        assertThat(choices()).isEmpty();
        assertThat(jdbc.queryForList("select 1 from app.alert_settings where user_id = ?", ana.getId())).isEmpty();
    }

    @Test
    void onlyATokenForThisPurposeOpensItAndItOpensNothingElse() throws Exception {
        String body = body(false, "EMAIL_LINK");

        send(put("/api/email/link/switch").content(body), null).andExpect(status().isForbidden());
        send(put("/api/email/link/switch").content(body), "account-erasure").andExpect(status().isForbidden());
        send(get("/api/users/me"), LINK).andExpect(status().isForbidden());
        send(get("/api/push/me"), LINK).andExpect(status().isForbidden());
    }

    private ResultActions turn(UUID userId, boolean isOn, String reason) throws Exception {
        return mvc.perform(put("/api/email/link/switch").content(body(isOn, reason)).contentType(MediaType.APPLICATION_JSON)
                .with(jwt().jwt(token -> token.subject(userId.toString()).claim("purpose", LINK))));
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String purpose) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).with(jwt().jwt(token -> {
            token.subject(ana.getId().toString()).claim("sid", UUID.randomUUID().toString());
            if (purpose != null) token.claim("purpose", purpose);
        })));
    }

    private static String body(boolean isOn, String reason) {
        return "{\"isOn\": %s, \"reason\": \"%s\", \"textVersion\": \"2026-12-24\", \"locale\": \"hr\"}".formatted(isOn, reason);
    }

    private Map<String, Object> settings() {
        return jdbc.queryForMap("select * from app.alert_settings where user_id = ?", ana.getId());
    }

    private List<Map<String, Object>> choices() {
        return jdbc.queryForList("select * from app.notification_choice where user_id = ? order by occurred_at", ana.getId());
    }
}
