package pingai.push;

import java.sql.Connection;
import java.sql.Statement;
import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

import pingai.shared.Timestamps;
import pingai.support.ApiContract;
import pingai.support.DatabaseRoles;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import pingai.user.AccountErased;
import pingai.user.User;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@MigratedPostgres
@TestPropertySource(properties = "push.public-key=the-public-key")
class PushEndpointsTest extends FullStackTest {

    private static final String CHOICE = "{\"textVersion\": \"2026-12-24\", \"source\": \"CARD\"}";

    @Autowired JdbcTemplate jdbc;
    @Autowired ApplicationEventPublisher events;
    @Autowired TransactionTemplate transaction;
    @Autowired PushDeviceCleanup cleanup;

    private final UUID phone = UUID.randomUUID();
    private final UUID laptop = UUID.randomUUID();
    private final String address = address();
    private User ana;

    @BeforeEach
    void setUp() {
        ana = newUser("ana");
    }

    @Test
    void turningPushOnIsForTheAccountAndSavesOnlyThisBrowser() throws Exception {
        JsonNode before = pushOf(phone);
        ApiContract.assertMatches("PushDto", before);
        assertThat(before.at("/publicKey").stringValue()).isEqualTo("the-public-key");
        assertThat(before.at("/isOn").isNull()).as("not chosen yet").isTrue();
        assertThat(before.at("/hour").intValue()).isEqualTo(12);

        save(ana, phone, address, CHOICE).andExpect(status().isNoContent());

        assertThat(isSaved(phone)).isTrue();
        assertThat(isSaved(laptop)).isFalse();
        assertThat(pushOf(laptop).at("/isOn").booleanValue()).isTrue();
        assertThat(choices()).singleElement().satisfies(choice -> assertThat(choice)
                .containsEntry("turned_on", true).containsEntry("text_version", "2026-12-24")
                .containsEntry("source", "CARD").containsEntry("locale", "hr"));
    }

    @Test
    void theLastDayAMessageReachedSomeoneIsNamedAndADayNobodyWasReachedIsNot() throws Exception {
        assertThat(pushOf(phone).at("/lastSentOn").isNull()).isTrue();

        jdbc.update("insert into app.push_message (user_id, local_date, claimed_at, delivered) values (?, '2026-12-23', now(), 1), (?, '2026-12-24', now(), 0)",
                ana.getId(), ana.getId());

        assertThat(pushOf(phone).at("/lastSentOn").stringValue()).isEqualTo("2026-12-23");
    }

    @Test
    void renewingAnUnchangedBrowserKeepsItsRowAndOnlyNotesTheVisit() throws Exception {
        save(ana, phone, address, CHOICE);
        Object id = devices(ana).getFirst().get("id");
        jdbc.update("update app.push_subscription set last_seen_at = last_seen_at - interval '20 days', failures = 2 where user_id = ?", ana.getId());

        save(ana, phone, address, "null").andExpect(status().isNoContent());

        assertThat(devices(ana)).singleElement().satisfies(device -> {
            assertThat(device).containsEntry("id", id).containsEntry("failures", 2);
            assertThat(((Timestamp) device.get("last_seen_at")).toLocalDateTime()).isAfter(Timestamps.nowUtc().minusDays(1));
        });
        assertThat(choices()).hasSize(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"EMAIL_LINK", "BOUNCE"})
    void aSignedInPersonCannotNameASourceThatIsNoScreen(String source) throws Exception {
        save(ana, phone, address, CHOICE.replace("CARD", source)).andExpect(status().isBadRequest());

        assertThat(choices()).isEmpty();
    }

    @Test
    void aBrowserIsNotSavedByItselfUnlessTheAccountHasPushOn() throws Exception {
        save(ana, phone, address, "null").andExpect(status().isNoContent());
        assertThat(devices(ana)).as("not chosen").isEmpty();

        save(ana, phone, address, CHOICE);
        save(ana, laptop, address(), "null").andExpect(status().isNoContent());
        assertThat(devices(ana)).as("on").hasSize(2);

        turnOff().andExpect(status().isNoContent());
        save(ana, phone, address, "null").andExpect(status().isNoContent());
        assertThat(devices(ana)).as("off").isEmpty();
    }

    @Test
    void aNewAddressReplacesTheOldOneOfTheSameSession() throws Exception {
        String renewed = address();
        save(ana, phone, address, CHOICE);
        save(ana, phone, renewed, "null").andExpect(status().isNoContent());

        assertThat(devices(ana)).singleElement().satisfies(device -> assertThat(device).containsEntry("endpoint", renewed));
    }

    @Test
    void someoneElseSigningInEndsTheEarlierPersonsPushThereEvenWithTheirOwnOff() throws Exception {
        User ivo = newUser("ivo");
        save(ana, phone, address, CHOICE);

        save(ivo, laptop, address, null).andExpect(status().isNoContent());

        assertThat(devices(ana)).isEmpty();
        assertThat(devices(ivo)).isEmpty();
    }

    @Test
    void aBrowserBelongsToWhoeverSignedInLast() throws Exception {
        User ivo = newUser("ivo");
        save(ana, phone, address, CHOICE);

        save(ivo, laptop, address, CHOICE).andExpect(status().isNoContent());

        assertThat(devices(ana)).isEmpty();
        assertThat(devices(ivo)).hasSize(1);
    }

    @Test
    void onlyAChangeOfTheSwitchIsRecordedAsAChoice() throws Exception {
        save(ana, phone, address, CHOICE);
        save(ana, laptop, address(), CHOICE).andExpect(status().isNoContent());
        turnOff().andExpect(status().isNoContent());
        turnOff().andExpect(status().isNoContent());

        assertThat(choices()).extracting(choice -> choice.get("turned_on")).containsExactlyInAnyOrder(true, false);
    }

    @Test
    void theOldestDeviceGoesPastTen() throws Exception {
        save(ana, phone, address, CHOICE);
        for (int device = 0; device < PushService.MAX_DEVICES; device++) {
            save(ana, UUID.randomUUID(), address(), "null").andExpect(status().isNoContent());
        }

        assertThat(devices(ana)).hasSize(PushService.MAX_DEVICES)
                .noneSatisfy(device -> assertThat(device).containsEntry("endpoint", address));
    }

    @Test
    void turningOffIsForEveryBrowserAndSigningOutOnlyForThisOne() throws Exception {
        save(ana, phone, address, CHOICE);
        save(ana, laptop, address(), "null");

        send(delete("/api/push/me/device"), ana, laptop).andExpect(status().isNoContent());
        assertThat(devices(ana)).hasSize(1);
        assertThat(pushOf(laptop).at("/isOn").booleanValue()).as("signing out is no change of mind").isTrue();

        save(ana, laptop, address(), "null");
        turnOff().andExpect(status().isNoContent());
        assertThat(devices(ana)).isEmpty();
        assertThat(pushOf(phone).at("/isOn").booleanValue()).isFalse();
        assertThat(choices()).hasSize(2).last().satisfies(choice -> assertThat(choice).containsEntry("turned_on", false));
    }

    @Test
    void signingOutTheOthersKeepsOnlyThisBrowser() throws Exception {
        save(ana, phone, address, CHOICE);
        save(ana, laptop, address(), "null");
        jdbc.update("update app.push_subscription set session_id = null, session_expires_at = now() where session_id = ?", laptop);

        send(delete("/api/push/me/other-devices"), ana, phone).andExpect(status().isNoContent());

        assertThat(devices(ana)).singleElement().satisfies(device -> assertThat(device).containsEntry("endpoint", address));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://example.com/push", "http://fcm.googleapis.com/fcm/send/a", "https://fcm.googleapis.com.example.com/a",
            "https://evilfcm.googleapis.com/a", "https://fcm.googleapis.com:8443/a", "https://fcm.googleapis.com@127.0.0.1/a",
            "https://127.0.0.1/a", "https://push.apple.com.example.com/a", "not an address"})
    void anAddressThatIsNoPushServiceIsRefused(String elsewhere) throws Exception {
        save(ana, phone, elsewhere, CHOICE).andExpect(status().isBadRequest());

        assertThat(devices(ana)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://jmt17.google.com/fcm/send/", "https://updates.push.services.mozilla.com/wpush/v2/", "https://web.push.apple.com/", "https://db5p.notify.windows.com/w/?token="})
    void theOtherPushServicesPass(String service) throws Exception {
        save(ana, phone, service + UUID.randomUUID(), CHOICE).andExpect(status().isNoContent());
    }

    @Test
    void theHourStaysBetweenEightAndTwentyOne() throws Exception {
        setHour(18).andExpect(status().isNoContent());
        assertThat(pushOf(phone).at("/hour").intValue()).isEqualTo(18);

        setHour(7).andExpect(status().isBadRequest());
        setHour(22).andExpect(status().isBadRequest());
        assertThat(pushOf(phone).at("/hour").intValue()).isEqualTo(18);
    }

    @Test
    void aDeletedAccountLeavesNothingBehind() throws Exception {
        save(ana, phone, address, CHOICE);
        setHour(18);
        jdbc.update("insert into app.push_message (user_id, local_date, claimed_at) values (?, current_date, now())", ana.getId());

        jdbc.update("insert into app.email_message (user_id, week_start, claimed_at) values (?, current_date, now())", ana.getId());

        transaction.executeWithoutResult(status -> events.publishEvent(new AccountErased(ana.getId(), null)));

        for (String table : List.of("push_subscription", "push_message", "email_message", "alert_settings", "notification_choice")) {
            assertThat(jdbc.queryForObject("select count(*) from app." + table + " where user_id = ?", Integer.class, ana.getId()))
                    .as(table).isZero();
        }
    }

    @Test
    void anEndedSessionTakesItsBrowserAndAnExpiredOneKeepsItForNinetyDays() throws Exception {
        UUID ended = UUID.randomUUID();
        for (UUID session : List.of(phone, laptop, ended)) save(ana, session, address(), CHOICE);

        withLoginTables(login -> {
            login.execute("insert into auth.session values ('" + phone + "', now() + interval '1 day'), ('" + laptop + "', now() - interval '1 minute')");
            cleanup.run();
            assertThat(sessions()).containsExactlyInAnyOrder(phone, null);

            login.execute("delete from auth.session where id = '" + laptop + "'");
            cleanup.run();
            assertThat(sessions()).as("the expired row is gone too").containsExactlyInAnyOrder(phone, null);

            jdbc.update("update app.push_subscription set last_seen_at = last_seen_at - interval '91 days' where user_id = ? and session_id is null", ana.getId());
            cleanup.run();
            assertThat(sessions()).containsExactly(phone);
        });
    }

    @Test
    void anExpiredSessionThatItsOwnBrowserDeletedKeepsPush() throws Exception {
        save(ana, phone, address, CHOICE);

        withLoginTables(login -> {
            login.execute("insert into auth.session values ('" + phone + "', now() + interval '1 day')");
            cleanup.run();

            login.execute("delete from auth.session");
            jdbc.update("update app.push_subscription set session_expires_at = session_expires_at - interval '2 days' where session_id = ?", phone);
            cleanup.run();

            assertThat(sessions()).containsExactly((UUID) null);
        });
    }

    @Test
    void signingOutJustBeforeTheSessionWouldExpireStillEndsPush() throws Exception {
        save(ana, phone, address, CHOICE);

        withLoginTables(login -> {
            jdbc.update("update app.push_subscription set session_expires_at = (now() at time zone 'UTC') - interval '1 minute' where session_id = ?", phone);
            cleanup.run();

            assertThat(sessions()).isEmpty();
        });
    }

    @Test
    void aNewPasswordAlsoEndsPushWhereTheSessionHadExpired() throws Exception {
        save(ana, laptop, address, CHOICE);

        withLoginTables(login -> {
            login.execute("insert into auth.session values ('" + laptop + "', now() - interval '1 minute')");
            login.execute("insert into auth.account values ('" + ana.getId() + "', 'credential', now() - interval '1 day')");
            cleanup.run();
            assertThat(sessions()).hasSize(1);

            login.execute("update auth.account set updated_at = now() + interval '1 minute'");
            cleanup.run();
            assertThat(sessions()).isEmpty();
        });
    }

    private interface LoginWork {
        void with(Statement login) throws Exception;
    }

    /** Only drizzle makes these tables, and these tests run Flyway alone. */
    private static void withLoginTables(LoginWork work) throws Exception {
        try (Connection owner = MigratedPostgres.Database.postgres().createConnection(""); Statement login = owner.createStatement()) {
            login.execute("set time zone 'UTC'");
            login.execute("create table auth.session (id uuid, expires_at timestamp)");
            login.execute("create table auth.account (user_id uuid, provider_id text, updated_at timestamp)");
            try {
                login.execute("grant select on auth.session, auth.account to " + DatabaseRoles.BACKEND);
                work.with(login);
            } finally {
                login.execute("drop table auth.session, auth.account");
            }
        }
    }

    private List<UUID> sessions() {
        return jdbc.queryForList("select session_id from app.push_subscription where user_id = ?", UUID.class, ana.getId());
    }

    private static String address() {
        return "https://fcm.googleapis.com/fcm/send/" + UUID.randomUUID();
    }

    private ResultActions save(User user, UUID session, String endpoint, String choice) throws Exception {
        return send(put("/api/push/me/device").content("""
                {"endpoint": "%s", "p256dh": "%s", "auth": "%s", "locale": "hr", "choice": %s}
                """.formatted(endpoint, "A".repeat(87), "B".repeat(22), choice)), user, session);
    }

    private ResultActions setHour(int hour) throws Exception {
        return send(put("/api/push/me/hour").content("{\"hour\": " + hour + "}"), ana, phone);
    }

    private JsonNode pushOf(UUID session) throws Exception {
        return body(send(get("/api/push/me"), ana, session).andExpect(status().isOk()));
    }

    private boolean isSaved(UUID session) throws Exception {
        return pushOf(session).at("/isDeviceSaved").booleanValue();
    }

    private ResultActions turnOff() throws Exception {
        return send(post("/api/push/me/off").content("""
                {"choice": {"textVersion": "2026-12-24", "source": "SETTINGS"}, "locale": "hr"}
                """), ana, phone);
    }

    private ResultActions send(MockHttpServletRequestBuilder request, User user, UUID session) throws Exception {
        return mvc.perform(request.with(inSession(user, session)).contentType(MediaType.APPLICATION_JSON));
    }

    private static RequestPostProcessor inSession(User user, UUID session) {
        return jwt().jwt(token -> token.subject(user.getId().toString()).claim("sid", session.toString()));
    }

    private List<Map<String, Object>> devices(User user) {
        return jdbc.queryForList("select * from app.push_subscription where user_id = ?", user.getId());
    }

    private List<Map<String, Object>> choices() {
        return jdbc.queryForList("select * from app.notification_choice where user_id = ? order by occurred_at", ana.getId());
    }
}
