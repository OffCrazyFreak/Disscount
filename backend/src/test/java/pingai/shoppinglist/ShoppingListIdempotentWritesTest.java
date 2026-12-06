package pingai.shoppinglist;

import pingai.support.FullStackTest;
import pingai.support.IncludingDeleted;
import pingai.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** An offline device replays its writes, so each one sent twice must leave the same state as sent once (issue #80). */
class ShoppingListIdempotentWritesTest extends FullStackTest {

    @Autowired ShoppingListRepository repository;

    private ShoppingListFixtures lists;
    private User owner;
    private User stranger;

    @BeforeEach
    void setUp() {
        lists = new ShoppingListFixtures(mvc, json);
        owner = newUser("owner");
        stranger = newUser("stranger");
    }

    private ResultActions putList(User caller, UUID id, String title) throws Exception {
        var request = put("/api/shopping-lists/{id}", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"" + title + "\"}");
        return mvc.perform(caller == null ? request : request.with(as(caller)));
    }

    /** With @GeneratedValue, Hibernate 7 treated a supplied id as a detached row and the save failed. */
    @Test
    void theEntityKeepsTheIdItWasGiven() {
        UUID id = UUID.randomUUID();

        ShoppingList saved = repository.saveAndFlush(ShoppingList.builder().id(id).ownerId(owner.getId()).title("x").build());

        assertThat(saved.getId()).isEqualTo(id);
    }

    @Test
    void aNewRowWithATakenIdFailsInsteadOfOverwritingIt() {
        UUID id = UUID.randomUUID();
        repository.saveAndFlush(ShoppingList.builder().id(id).ownerId(owner.getId()).title("Prva").build());

        assertThatThrownBy(() -> repository.saveAndFlush(
                ShoppingList.builder().id(id).ownerId(stranger.getId()).title("Druga").build()))
                .isInstanceOf(DataAccessException.class);

        assertThat(repository.findById(id)).hasValueSatisfying(list -> {
            assertThat(list.getOwnerId()).isEqualTo(owner.getId());
            assertThat(list.getTitle()).isEqualTo("Prva");
        });
    }

    @Test
    void aPutCreatesTheListOnceUnderTheSentId() throws Exception {
        UUID id = UUID.randomUUID();

        putList(owner, id, "Vikend").andExpect(status().isOk());
        JsonNode second = body(putList(owner, id, "Vikend").andExpect(status().isOk()));

        assertThat(second.get("id").asString()).isEqualTo(id.toString());
        JsonNode mine = body(mvc.perform(get("/api/shopping-lists/me").with(as(owner))).andExpect(status().isOk()));
        assertThat(mine).singleElement().satisfies(list -> assertThat(list.get("title").asString()).isEqualTo("Vikend"));
    }

    @Test
    void aPutOfADeletedListAnswers404AndRevivesNothing() throws Exception {
        UUID id = UUID.randomUUID();
        putList(owner, id, "Vikend").andExpect(status().isOk());
        mvc.perform(delete("/api/shopping-lists/{id}", id).with(as(owner))).andExpect(status().isNoContent());

        putList(owner, id, "Vikend").andExpect(status().isNotFound());

        assertThat(IncludingDeleted.find(entityManager, ShoppingList.class, id))
                .hasValueSatisfying(list -> assertThat(list.getDeletedAt()).isNotNull());
    }

    @Test
    void aPutOfSomeoneElsesListAnswers404AndChangesNothing() throws Exception {
        String theirs = lists.createList(owner, "Tjedna kupnja", null);

        putList(stranger, UUID.fromString(theirs), "Moja").andExpect(status().isNotFound());

        JsonNode list = body(mvc.perform(get("/api/shopping-lists/{id}", theirs).with(as(owner))).andExpect(status().isOk()));
        assertThat(list.get("title").asString()).isEqualTo("Tjedna kupnja");
    }

    @Test
    void anAnonymousPutOfAnUnknownIdAnswers404LikeAPrivateList() throws Exception {
        putList(null, UUID.randomUUID(), "Moja").andExpect(status().isNotFound());
    }

    @Test
    void anEditLinkMayStillRenameAndAShopLinkMayNot() throws Exception {
        UUID edit = UUID.fromString(lists.createList(owner, "Dijeljena", "EDIT"));
        UUID shop = UUID.fromString(lists.createList(owner, "Trgovina", "SHOP"));

        putList(stranger, edit, "Preimenovana").andExpect(status().isOk());
        putList(stranger, shop, "Preimenovana").andExpect(status().isForbidden());

        assertThat(repository.findById(edit)).hasValueSatisfying(list -> {
            assertThat(list.getTitle()).isEqualTo("Preimenovana");
            assertThat(list.getOwnerId()).isEqualTo(owner.getId());
        });
    }

    @Test
    void aRepeatDeleteOfYourOwnListAnswers204() throws Exception {
        String id = lists.createList(owner, "Vikend", null);

        mvc.perform(delete("/api/shopping-lists/{id}", id).with(as(owner))).andExpect(status().isNoContent());
        mvc.perform(delete("/api/shopping-lists/{id}", id).with(as(owner))).andExpect(status().isNoContent());
    }

    @Test
    void aDeleteOfAnUnknownOrSomeoneElsesDeletedListAnswers404() throws Exception {
        String id = lists.createList(owner, "Vikend", null);
        mvc.perform(delete("/api/shopping-lists/{id}", id).with(as(owner))).andExpect(status().isNoContent());

        mvc.perform(delete("/api/shopping-lists/{id}", id).with(as(stranger))).andExpect(status().isNotFound());
        mvc.perform(delete("/api/shopping-lists/{id}", id)).andExpect(status().isNotFound());
        mvc.perform(delete("/api/shopping-lists/{id}", UUID.randomUUID()).with(as(owner))).andExpect(status().isNotFound());
    }
}
