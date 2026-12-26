package pingai.shoppinglist;

import pingai.support.FullStackTest;
import pingai.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A PATCH changes only what it sends, so a reorder from a stale device keeps the newest title. */
class ShoppingListPatchTest extends FullStackTest {

    private ShoppingListFixtures lists;
    private User owner;
    private String listId;

    @BeforeEach
    void setUp() throws Exception {
        lists = new ShoppingListFixtures(mvc, json);
        owner = newUser("owner");
        listId = lists.createList(owner, "Tjedni", null);
    }

    private MockHttpServletRequestBuilder patchList(String id, String body) {
        return patch("/api/shopping-lists/{id}", id).contentType(MediaType.APPLICATION_JSON).content(body);
    }

    @Test
    void aReorderKeepsTheTitleAndARenameKeepsTheOrder() throws Exception {
        mvc.perform(patchList(listId, "{\"title\":\"Vikend\"}").with(as(owner))).andExpect(status().isOk());

        JsonNode reordered = body(mvc.perform(patchList(listId, "{\"aisleOrder\":[\"frozen\"]}").with(as(owner)))
                .andExpect(status().isOk()));
        assertThat(reordered.get("title").asString()).isEqualTo("Vikend");
        assertThat(reordered.get("aisleOrder").get(0).asString()).isEqualTo("frozen");

        JsonNode renamed = body(mvc.perform(patchList(listId, "{\"title\":\"Tjedni\"}").with(as(owner)))
                .andExpect(status().isOk()));
        assertThat(renamed.get("aisleOrder").get(0).asString()).isEqualTo("frozen");
    }

    @Test
    void keepsThePutRulesOnAccess() throws Exception {
        User visitor = newUser("visitor");

        lists.share(owner, listId, "Tjedni", "SHOP");
        mvc.perform(patchList(listId, "{\"aisleOrder\":[\"frozen\"]}").with(as(visitor))).andExpect(status().isForbidden());

        lists.share(owner, listId, "Tjedni", "EDIT");
        mvc.perform(patchList(listId, "{\"linkAccess\":\"NONE\"}").with(as(visitor))).andExpect(status().isForbidden());
        mvc.perform(patchList(listId, "{\"aisleOrder\":[\"frozen\"]}")).andExpect(status().isUnauthorized());
        mvc.perform(patchList(listId, "{\"aisleOrder\":[\"frozen\"]}").with(as(visitor))).andExpect(status().isOk());
    }

    @Test
    void neverCreatesAListAndRefusesABlankTitle() throws Exception {
        mvc.perform(patchList(UUID.randomUUID().toString(), "{\"title\":\"Novi\"}").with(as(owner)))
                .andExpect(status().isNotFound());
        mvc.perform(patchList(listId, "{\"title\":\"   \"}").with(as(owner))).andExpect(status().isBadRequest());
    }
}
