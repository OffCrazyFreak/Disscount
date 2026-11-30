package disscount.schema;

import java.util.UUID;

import disscount.support.FullStackTest;
import disscount.support.MigratedPostgres;
import disscount.user.User;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A share link grants at most EDIT, held by the column's CHECK on PostgreSQL and by the type the entity reads it as. */
// Beside the other migrated schema tests, which run before the context cache can evict the shared Postgres context.
@MigratedPostgres
class ShareLinkCeilingPostgresTest extends FullStackTest {

    @Autowired JdbcTemplate jdbc;

    @Test
    void theColumnRefusesOwner() throws Exception {
        UUID listId = createList(newUser("owner"), "EDIT");

        assertThatThrownBy(() -> jdbc.update("UPDATE app.shopping_list SET link_access = 'OWNER' WHERE id = ?", listId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_shopping_list_link_access");
    }

    @Test
    void theWidestLinkGivesASignedInVisitorEditAndNothingMore() throws Exception {
        UUID listId = createList(newUser("owner"), "EDIT");
        User visitor = newUser("visitor");

        String access = body(mvc.perform(get("/api/shopping-lists/{id}", listId).with(as(visitor)))
                .andExpect(status().isOk())).get("myAccess").asString();

        assertThat(access).isEqualTo("EDIT");
        mvc.perform(delete("/api/shopping-lists/{id}", listId).with(as(visitor))).andExpect(status().isForbidden());
    }

    private UUID createList(User owner, String linkAccess) throws Exception {
        String request = "{\"title\":\"Popis\",\"linkAccess\":\"" + linkAccess + "\"}";

        return UUID.fromString(body(mvc.perform(post("/api/shopping-lists")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request)
                        .with(as(owner)))
                .andExpect(status().isOk())).get("id").asString());
    }
}
