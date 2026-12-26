package pingai.shoppinglist.item;

import pingai.support.FullStackTest;
import pingai.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** An offline device replays its writes, so each one sent twice must leave the same state as sent once (issue #80). */
class ShoppingListItemIdempotentWritesTest extends FullStackTest {

    private User owner;
    private User stranger;
    private String listId;

    @BeforeEach
    void setUp() throws Exception {
        owner = newUser("owner");
        stranger = newUser("stranger");
        listId = createList(owner, null);
    }

    private String createList(User caller, String linkAccess) throws Exception {
        String body = linkAccess == null ? "{\"title\":\"Lista\"}" : "{\"title\":\"Lista\",\"linkAccess\":\"" + linkAccess + "\"}";
        return body(mvc.perform(post("/api/shopping-lists").with(as(caller))
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk())).get("id").asString();
    }

    private ResultActions putItem(User caller, String list, Object itemId, String body) throws Exception {
        return mvc.perform(put("/api/shopping-lists/{id}/items/{itemId}", list, itemId).with(as(caller))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions patchItem(User caller, String list, Object itemId, String body) throws Exception {
        var request = patch("/api/shopping-lists/{id}/items/{itemId}", list, itemId)
                .contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(caller == null ? request : request.with(as(caller)));
    }

    private ResultActions deleteItem(User caller, String list, Object itemId) throws Exception {
        return mvc.perform(delete("/api/shopping-lists/{id}/items/{itemId}", list, itemId).with(as(caller)));
    }

    private JsonNode items(String list) throws Exception {
        return body(mvc.perform(get("/api/shopping-lists/{id}", list).with(as(owner))).andExpect(status().isOk())).get("items");
    }

    @Test
    void aPutCreatesTheItemOnceWithTheAmountAsSent() throws Exception {
        UUID id = UUID.randomUUID();
        String item = "{\"name\":\"Mlijeko\",\"amount\":3}";

        putItem(owner, listId, id, item).andExpect(status().isOk());
        putItem(owner, listId, id, item).andExpect(status().isOk());

        assertThat(items(listId)).singleElement().satisfies(row -> {
            assertThat(row.get("id").asString()).isEqualTo(id.toString());
            assertThat(row.get("amount").asInt()).isEqualTo(3);
        });
    }

    @Test
    void aPutNeverMergesIntoARowWithTheSameName() throws Exception {
        putItem(owner, listId, UUID.randomUUID(), "{\"name\":\"Mlijeko\",\"amount\":2}").andExpect(status().isOk());
        putItem(owner, listId, UUID.randomUUID(), "{\"name\":\"mlijeko\",\"amount\":1}").andExpect(status().isOk());

        assertThat(items(listId)).hasSize(2);
    }

    @Test
    void aPutOfADeletedItemOrOneOnAnotherListAnswers404() throws Exception {
        UUID deleted = UUID.randomUUID();
        putItem(owner, listId, deleted, "{\"name\":\"Kruh\"}").andExpect(status().isOk());
        deleteItem(owner, listId, deleted).andExpect(status().isNoContent());
        UUID elsewhere = UUID.randomUUID();
        String otherList = createList(owner, null);
        putItem(owner, otherList, elsewhere, "{\"name\":\"Sir\"}").andExpect(status().isOk());

        putItem(owner, listId, deleted, "{\"name\":\"Kruh\"}").andExpect(status().isNotFound());
        putItem(owner, listId, elsewhere, "{\"name\":\"Sir\"}").andExpect(status().isNotFound());

        assertThat(items(listId)).isEmpty();
        assertThat(items(otherList)).singleElement().satisfies(row -> assertThat(row.get("name").asString()).isEqualTo("Sir"));
    }

    @Test
    void onlyTheOwnerCreatesButAnEditorStillUpdates() throws Exception {
        String shared = createList(owner, "EDIT");
        UUID id = UUID.randomUUID();
        putItem(owner, shared, id, "{\"name\":\"Kruh\"}").andExpect(status().isOk());

        putItem(stranger, shared, UUID.randomUUID(), "{\"name\":\"Pivo\"}").andExpect(status().isForbidden());
        putItem(stranger, shared, id, "{\"name\":\"Kruh\",\"amount\":2}").andExpect(status().isOk());

        assertThat(items(shared)).singleElement().satisfies(row -> assertThat(row.get("amount").asInt()).isEqualTo(2));
    }

    @Test
    void aStrangerGets404OnAPrivateListsItems() throws Exception {
        UUID id = UUID.randomUUID();
        putItem(owner, listId, id, "{\"name\":\"Kruh\"}").andExpect(status().isOk());

        putItem(stranger, listId, UUID.randomUUID(), "{\"name\":\"Pivo\"}").andExpect(status().isNotFound());
        patchItem(stranger, listId, id, "{\"isChecked\":true}").andExpect(status().isNotFound());
        deleteItem(stranger, listId, id).andExpect(status().isNotFound());
    }

    @Test
    void aRepeatDeleteAnswers204AndAnUnknownOrForeignIdAnswers404() throws Exception {
        UUID id = UUID.randomUUID();
        putItem(owner, listId, id, "{\"name\":\"Kruh\"}").andExpect(status().isOk());
        String otherList = createList(owner, null);

        deleteItem(owner, listId, id).andExpect(status().isNoContent());
        deleteItem(owner, listId, id).andExpect(status().isNoContent());
        deleteItem(owner, otherList, id).andExpect(status().isNotFound());
        deleteItem(owner, listId, UUID.randomUUID()).andExpect(status().isNotFound());
    }

    @Test
    void aPatchChangesOnlyTheFieldsSentAndRepeatsToTheSameState() throws Exception {
        UUID id = UUID.randomUUID();
        putItem(owner, listId, id, "{\"name\":\"Kruh\",\"amount\":4,\"chainCode\":\"konzum\",\"avgPrice\":1.5}")
                .andExpect(status().isOk());

        patchItem(owner, listId, id, "{\"isChecked\":true}").andExpect(status().isOk());
        JsonNode row = body(patchItem(owner, listId, id, "{\"isChecked\":true}").andExpect(status().isOk()));

        assertThat(row.get("isChecked").asBoolean()).isTrue();
        assertThat(row.get("name").asString()).isEqualTo("Kruh");
        assertThat(row.get("amount").asInt()).isEqualTo(4);
        assertThat(row.get("chainCode").asString()).isEqualTo("konzum");
        assertThat(row.get("avgPrice").decimalValue()).isEqualByComparingTo("1.5");
    }

    @Test
    void anExplicitNullClearsAPriceAndAMissingOneKeepsIt() throws Exception {
        UUID id = UUID.randomUUID();
        putItem(owner, listId, id, "{\"name\":\"Kruh\",\"isChecked\":true,\"avgPrice\":1.5,\"storePrice\":1.2}")
                .andExpect(status().isOk());

        JsonNode row = body(patchItem(owner, listId, id, "{\"isChecked\":false,\"avgPrice\":null}").andExpect(status().isOk()));

        assertThat(row.get("isChecked").asBoolean()).isFalse();
        assertThat(row.get("avgPrice").isNull()).isTrue();
        assertThat(row.get("storePrice").decimalValue()).isEqualByComparingTo("1.2");
    }

    @Test
    void aShopLinkPatchTicksButLeavesTheStructuralFields() throws Exception {
        String shared = createList(owner, "SHOP");
        UUID id = UUID.randomUUID();
        putItem(owner, shared, id, "{\"name\":\"Kruh\",\"amount\":2}").andExpect(status().isOk());

        patchItem(stranger, shared, id, "{\"isChecked\":true,\"name\":\"Pivo\",\"amount\":9}").andExpect(status().isOk());
        patchItem(null, shared, id, "{\"isChecked\":false}").andExpect(status().isUnauthorized());

        assertThat(items(shared)).singleElement().satisfies(row -> {
            assertThat(row.get("isChecked").asBoolean()).isTrue();
            assertThat(row.get("name").asString()).isEqualTo("Kruh");
            assertThat(row.get("amount").asInt()).isEqualTo(2);
        });
    }

    @Test
    void aPatchOfAnUnknownItemOrABadValueIsRefused() throws Exception {
        UUID id = UUID.randomUUID();
        putItem(owner, listId, id, "{\"name\":\"Kruh\"}").andExpect(status().isOk());

        patchItem(owner, listId, UUID.randomUUID(), "{\"isChecked\":true}").andExpect(status().isNotFound());
        patchItem(owner, listId, id, "{\"amount\":0}").andExpect(status().isBadRequest());
        patchItem(owner, listId, id, "{\"name\":\"  \"}").andExpect(status().isBadRequest());
        patchItem(owner, listId, id, "{\"avgPrice\":-1}").andExpect(status().isBadRequest());
    }
}
