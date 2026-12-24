package pingai.push.email;

import java.time.LocalDate;
import java.time.ZoneId;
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
class EmailEndpointsTest extends FullStackTest {

    @Autowired JdbcTemplate jdbc;

    private User ana;

    @BeforeEach
    void setUp() {
        ana = newUser("ana");
    }

    @Test
    void itIsOffOnSaturdayUntilThePersonChooses() throws Exception {
        send(get("/api/email/me")).andExpect(jsonPath("$.isOn").doesNotExist()).andExpect(jsonPath("$.day").value(6));

        turn(true, "SETTINGS").andExpect(status().isNoContent());
        setDay(2).andExpect(status().isNoContent());

        send(get("/api/email/me")).andExpect(jsonPath("$.isOn").value(true)).andExpect(jsonPath("$.day").value(2));
    }

    @Test
    void onlyAChangeIsRecordedWithTheScreenItWasMadeOn() throws Exception {
        turn(true, "CARD");
        turn(true, "SETTINGS").andExpect(status().isNoContent());
        turn(false, "SETTINGS");

        assertThat(jdbc.queryForList("select channel || ' ' || source || ' ' || turned_on from app.notification_choice where user_id = ? order by occurred_at",
                String.class, ana.getId())).containsExactly("EMAIL CARD true", "EMAIL SETTINGS false");
    }

    @Test
    void turningItOnAndMovingTheDayStartTheWeekAnew() throws Exception {
        turn(true, "SETTINGS");
        assertThat(since()).isEqualTo(LocalDate.now(ZoneId.of("Europe/Zagreb")));

        jdbc.update("update app.alert_settings set email_since = '2026-01-01' where user_id = ?", ana.getId());
        setDay(6).andExpect(status().isNoContent());
        assertThat(since()).as("the same day").isEqualTo(LocalDate.parse("2026-01-01"));

        setDay(7);
        assertThat(since()).isEqualTo(LocalDate.now(ZoneId.of("Europe/Zagreb")));
    }

    @Test
    void aDayOutsideTheWeekAndASourceThatIsNoScreenAreRefused() throws Exception {
        setDay(0).andExpect(status().isBadRequest());
        setDay(8).andExpect(status().isBadRequest());
        turn(true, "EMAIL_LINK").andExpect(status().isBadRequest());
    }

    private LocalDate since() {
        return jdbc.queryForObject("select email_since from app.alert_settings where user_id = ?", LocalDate.class, ana.getId());
    }

    private ResultActions turn(boolean isOn, String source) throws Exception {
        return send(put("/api/email/me/switch").content("""
                {"isOn": %s, "choice": {"textVersion": "2026-12-24", "source": "%s"}, "locale": "hr"}
                """.formatted(isOn, source)));
    }

    private ResultActions setDay(int day) throws Exception {
        return send(put("/api/email/me/day").content("{\"day\": " + day + "}"));
    }

    private ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON)
                .with(jwt().jwt(token -> token.subject(ana.getId().toString()).claim("sid", UUID.randomUUID().toString()))));
    }
}
