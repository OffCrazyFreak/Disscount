package pingai.shoppinglist;

import pingai.support.FullStackTest;
import pingai.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** One aisle order per list, so everyone sharing it walks the same groups. */
class ShoppingListAisleOrderTest extends FullStackTest {

    private ShoppingListFixtures lists;
    private User owner;
    private String listId;

    @BeforeEach
    void setUp() throws Exception {
        lists = new ShoppingListFixtures(mvc, json);
        owner = newUser("owner");
        listId = lists.createList(owner, "Tjedni", null);
    }

    private ResultActions save(User user, String body) throws Exception {
        return mvc.perform(patch("/api/shopping-lists/{id}", listId).with(as(user))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions rename(String title) throws Exception {
        return mvc.perform(put("/api/shopping-lists/{id}", listId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"" + title + "\"}"));
    }

    private List<String> orderOf(JsonNode list) {
        List<String> order = new ArrayList<>();
        list.get("aisleOrder").forEach(id -> order.add(id.asString()));
        return order;
    }

    @Test
    void aNewListHasNoOrderAndASavedOneDropsRepeats() throws Exception {
        JsonNode fresh = body(mvc.perform(get("/api/shopping-lists/{id}", listId).with(as(owner))));
        assertThat(fresh.get("aisleOrder").isNull()).isTrue();

        JsonNode saved = body(save(owner, "{\"title\":\"Tjedni\",\"aisleOrder\":[\"bakery\",\"frozen\",\"bakery\"]}")
                .andExpect(status().isOk()));
        assertThat(orderOf(saved)).containsExactly("bakery", "frozen");
    }

    @Test
    void aRenameWithoutTheOrderKeepsItAndAnEmptyOrderResetsIt() throws Exception {
        save(owner, "{\"title\":\"Tjedni\",\"aisleOrder\":[\"frozen\"]}").andExpect(status().isOk());

        JsonNode renamed = body(rename("Vikend").andExpect(status().isOk()));
        assertThat(orderOf(renamed)).containsExactly("frozen");

        JsonNode reset = body(save(owner, "{\"title\":\"Vikend\",\"aisleOrder\":[]}").andExpect(status().isOk()));
        assertThat(reset.get("aisleOrder").isNull()).isTrue();
    }

    @Test
    void anEditLinkMayReorderAndAShopLinkMayNot() throws Exception {
        User editor = newUser("editor");
        lists.share(owner, listId, "Tjedni", "SHOP");
        save(editor, "{\"title\":\"Tjedni\",\"aisleOrder\":[\"frozen\"]}").andExpect(status().isForbidden());

        lists.share(owner, listId, "Tjedni", "EDIT");
        JsonNode seen = body(save(editor, "{\"title\":\"Tjedni\",\"aisleOrder\":[\"frozen\"]}").andExpect(status().isOk()));
        assertThat(orderOf(seen)).containsExactly("frozen");
    }

    @Test
    void refusesAnIdThatIsNoAisleKeyANullAndTooLongAnOrder() throws Exception {
        save(owner, "{\"title\":\"Tjedni\",\"aisleOrder\":[\"Smrznuto voće\"]}").andExpect(status().isBadRequest());
        save(owner, "{\"title\":\"Tjedni\",\"aisleOrder\":[null]}").andExpect(status().isBadRequest());

        String tooMany = "\"a\",".repeat(64) + "\"a\"";
        save(owner, "{\"title\":\"Tjedni\",\"aisleOrder\":[" + tooMany + "]}").andExpect(status().isBadRequest());
    }

    @Test
    void aCopyKeepsTheOrder() throws Exception {
        save(owner, "{\"title\":\"Tjedni\",\"aisleOrder\":[\"frozen\",\"bakery\"]}").andExpect(status().isOk());

        JsonNode copy = body(mvc.perform(post("/api/shopping-lists/{id}/copy", listId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"Kopija\"}")).andExpect(status().isOk()));
        assertThat(orderOf(copy)).containsExactly("frozen", "bakery");
    }
}
