package pingai.price;

import java.sql.SQLException;

import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static pingai.support.MigratedPostgres.Database.runAsWorker;

@MigratedPostgres
class KeptAnswersTest extends FullStackTest {

    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void rebuildAfterAnImport() throws SQLException {
        runAsWorker("""
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains)
                values ('2026-12-07', '2026-12-07T14:07:32Z', 1, null, now() - interval '1 hour', '[]');
                insert into prices.price_group_state (version, filled_at)
                values ('2026-12-07|2026-12-07T14:07:32.000Z', now() - interval '1 hour');
                delete from prices.search_state;
                insert into prices.search_state (rebuilt_at, results_prepared) values (now() - interval '50 minutes', true);
                """);
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        runAsWorker("delete from prices.archive_version; delete from prices.search_state; delete from prices.price_group_state;");
    }

    private String rebuild() {
        return jdbc.queryForObject("select max(rebuilt_at)::text from prices.search_state", String.class);
    }

    private ResultActions ask(String rebuiltAt, String form) throws Exception {
        return mvc.perform(get("/v1/chains").param("v", rebuiltAt).param("f", form)).andExpect(status().isOk());
    }

    private static void assertKept(ResultActions answer, boolean kept) throws Exception {
        answer.andExpect(header().string(KeptAnswers.EDGE_HEADER, kept ? "public, max-age=86400" : "no-store"))
                .andExpect(header().string("Cache-Control", kept ? "max-age=300, public" : "max-age=300, private"));
    }

    @Test
    void keepsAnAnswerOnlyUnderTheCurrentRebuildAndForm() throws Exception {
        assertKept(ask(rebuild(), KeptAnswers.FORM), true);

        assertKept(ask("2026-01-01 00:00:00+01", KeptAnswers.FORM), false);
        assertKept(ask(rebuild(), "0"), false);
        assertKept(mvc.perform(get("/v1/chains")), false);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/v1/chains?", "/v1/search?q=kava", "/v1/search/facets?q=kava", "/v1/price-history?keys=1&from=2026-12-01"})
    void coversTheReadsPeopleShare(String path) throws Exception {
        assertKept(mvc.perform(get(path).param("v", rebuild()).param("f", KeptAnswers.FORM)), true);
    }

    private void assertVersionIsCurrent(boolean current) throws Exception {
        mvc.perform(get("/v1/search/version")).andExpect(jsonPath("$.current").value(current));
    }

    @Test
    void keepsNothingBetweenAnImportAndItsRebuild() throws Exception {
        assertVersionIsCurrent(true);

        runAsWorker("update prices.archive_version set imported_at = now()");

        assertVersionIsCurrent(false);
        assertKept(ask(rebuild(), KeptAnswers.FORM), false);
    }

    @ParameterizedTest
    @ValueSource(strings = {"delete from prices.price_group_state", "update prices.price_group_state set version = 'old'"})
    void keepsNothingWithoutMatchingPriceGroups(String change) throws Exception {
        runAsWorker(change);
        assertVersionIsCurrent(false);
        assertKept(ask(rebuild(), KeptAnswers.FORM), false);
    }

    @Test
    void keepsNothingAfterARefillUntilSearchCatchesUp() throws Exception {
        assertVersionIsCurrent(true);
        runAsWorker("update prices.price_group_state set filled_at = now()");

        assertVersionIsCurrent(false);
        assertKept(ask(rebuild(), KeptAnswers.FORM), false);
    }

    @Test
    void keepsNothingFromARebuildThatDidNotPrepareTheResults() throws Exception {
        runAsWorker("update prices.search_state set results_prepared = false");

        assertKept(ask(rebuild(), KeptAnswers.FORM), false);
    }
}
