package disscount.preferences;

import java.util.stream.Collectors;
import java.util.stream.IntStream;

import disscount.support.FullStackTest;
import disscount.user.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A bulk replace without its list is a validation 400, not the NullPointerException the service would throw. */
class BulkListRequiredTest extends FullStackTest {

    @ParameterizedTest
    @ValueSource(strings = {"/api/pinned-stores/bulk", "/api/pinned-places/bulk", "/api/favorite-stores/bulk"})
    void aBodyWithoutTheListIsAValidationError(String url) throws Exception {
        User caller = newUser("caller");

        mvc.perform(put(url).with(as(caller)).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.type").value("urn:disscount:validation"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/pinned-stores/bulk", "/api/pinned-places/bulk", "/api/favorite-stores/bulk"})
    void anExplicitNullListIsAValidationError(String url) throws Exception {
        User caller = newUser("caller");
        String field = url.contains("places") ? "places" : "stores";

        mvc.perform(put(url).with(as(caller)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"" + field + "\":null}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.type").value("urn:disscount:validation"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/pinned-stores/bulk", "/api/pinned-places/bulk", "/api/favorite-stores/bulk"})
    void aNullEntryIsAValidationError(String url) throws Exception {
        User caller = newUser("caller");
        String field = url.contains("places") ? "places" : "stores";

        mvc.perform(put(url).with(as(caller)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"" + field + "\":[null]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.type").value("urn:disscount:validation"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "/api/pinned-places/bulk | places | {\"placeApiId\":\"mjesto-%d\",\"placeName\":\"Mjesto %<d\"} | Možeš prikvačiti najviše 50 mjesta.",
            "/api/pinned-stores/bulk | stores | {\"storeApiId\":\"trgovina-%d\",\"storeName\":\"Trgovina %<d\"} | Možeš prikvačiti najviše 50 trgovina."})
    void aFiftyFirstPinIsAFieldErrorThatStatesTheLimit(String url, String field, String entry, String message) throws Exception {
        User caller = newUser("caller");
        String pins = IntStream.range(0, 51)
                .mapToObj(entry::formatted)
                .collect(Collectors.joining(",", "{\"" + field + "\":[", "]}"));

        mvc.perform(put(url).with(as(caller)).contentType(MediaType.APPLICATION_JSON).content(pins))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors." + field).value(message));
    }

    @Test
    void anEleventhFavoriteIsAFieldErrorThatStatesTheLimit() throws Exception {
        User caller = newUser("caller");
        String stores = IntStream.range(0, 11)
                .mapToObj(index -> "{\"storeKey\":\"trgovina-" + index + "\"}")
                .collect(Collectors.joining(",", "{\"stores\":[", "]}"));

        mvc.perform(put("/api/favorite-stores/bulk").with(as(caller)).contentType(MediaType.APPLICATION_JSON).content(stores))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.stores").value("Možeš spremiti najviše 10 omiljenih trgovina."));
    }
}
