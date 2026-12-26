package pingai.watchlist;

import pingai.support.FullStackTest;
import pingai.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** An offline device replays its writes, so each one sent twice must leave the same state as sent once (issue #80). */
class WatchlistIdempotentWritesTest extends FullStackTest {

    @Autowired WatchlistItemRepository watchlist;

    private User owner;
    private User stranger;

    @BeforeEach
    void setUp() {
        owner = newUser("owner");
        stranger = newUser("stranger");
    }

    private ResultActions putWatch(User caller, UUID id, String type, double threshold) throws Exception {
        return mvc.perform(put("/api/watchlist/{id}", id).with(as(caller)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productApiId\":\"3850123456789\",\"watchType\":\"" + type + "\",\"thresholdValue\":" + threshold + "}"));
    }

    @Test
    void aPutCreatesTheWatchOnceUnderTheSentId() throws Exception {
        UUID id = UUID.randomUUID();

        putWatch(owner, id, "PERCENTAGE", 10).andExpect(status().isOk());
        JsonNode second = body(putWatch(owner, id, "PERCENTAGE", 15).andExpect(status().isOk()));

        assertThat(second.get("id").asString()).isEqualTo(id.toString());
        assertThat(watchlist.findByUserId(owner.getId())).singleElement()
                .satisfies(item -> assertThat(item.getThresholdValue()).isEqualTo(15.0));
    }

    @Test
    void aSecondIdForTheSameWatchAnswersTheExistingRow() throws Exception {
        UUID first = UUID.randomUUID();
        putWatch(owner, first, "PERCENTAGE", 10).andExpect(status().isOk());

        JsonNode answer = body(putWatch(owner, UUID.randomUUID(), "PERCENTAGE", 20).andExpect(status().isOk()));

        assertThat(answer.get("id").asString()).isEqualTo(first.toString());
        assertThat(watchlist.findByUserId(owner.getId())).singleElement()
                .satisfies(item -> assertThat(item.getThresholdValue()).isEqualTo(20.0));
    }

    @Test
    void aPutOfADeletedWatchAnswers404AndRevivesNothing() throws Exception {
        UUID id = UUID.randomUUID();
        putWatch(owner, id, "PERCENTAGE", 10).andExpect(status().isOk());
        mvc.perform(delete("/api/watchlist/{id}", id).with(as(owner))).andExpect(status().isNoContent());

        putWatch(owner, id, "PERCENTAGE", 10).andExpect(status().isNotFound());

        assertThat(watchlist.findByUserId(owner.getId())).isEmpty();
    }

    @Test
    void aPutOfSomeoneElsesWatchAnswers404AndChangesNothing() throws Exception {
        UUID theirs = UUID.randomUUID();
        putWatch(owner, theirs, "PERCENTAGE", 10).andExpect(status().isOk());

        putWatch(stranger, theirs, "PERCENTAGE", 50).andExpect(status().isNotFound());

        assertThat(watchlist.findByUserId(owner.getId())).singleElement()
                .satisfies(item -> assertThat(item.getThresholdValue()).isEqualTo(10.0));
        assertThat(watchlist.findByUserId(stranger.getId())).isEmpty();
    }
}
