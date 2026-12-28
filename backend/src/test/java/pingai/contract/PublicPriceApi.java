package pingai.contract;

import pingai.price.KeptAnswers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

import java.nio.file.Path;
import java.util.Set;

/** The public price addresses (/v1) cut out of the full API description, with the shapes they use. */
final class PublicPriceApi {

    static final Path FILE = Path.of("..", "contracts", "openapi-v1.json");

    // api/nginx.conf says why it leaves these out too.
    static final Set<String> CLOSED = Set.of("/v1/offers/nearby", "/v1/store-hours", "/v1/categories/first-products");

    private static final String SCHEMAS = "#/components/schemas/";

    private PublicPriceApi() {}

    static ObjectNode of(JsonNode apiDocs) {
        ObjectNode api = ((ObjectNode) apiDocs).objectNode();
        api.set("openapi", apiDocs.path("openapi"));
        // The address differs per environment, so no servers; the web app's test holds PRICE_FORM to the version.
        api.putObject("info").put("title", "PingAI prices").put("version", KeptAnswers.FORM);

        ObjectNode paths = api.putObject("paths");
        for (String path : apiDocs.path("paths").propertyNames()) {
            if (path.startsWith("/v1/") && !CLOSED.contains(path)) paths.set(path, apiDocs.path("paths").get(path));
        }

        // Nobody signs in here, and the login schemes are described in the full document only.
        for (JsonNode path : paths) {
            for (JsonNode operation : path) ((ObjectNode) operation).remove("security");
        }

        ObjectNode schemas = api.putObject("components").putObject("schemas");
        addReferenced(paths, apiDocs.at("/components/schemas"), schemas);

        return api;
    }

    private static void addReferenced(JsonNode node, JsonNode all, ObjectNode kept) {
        for (JsonNode reference : node.findValues("$ref")) {
            String name = reference.asString().substring(SCHEMAS.length());

            if (!kept.has(name)) {
                kept.set(name, all.get(name));
                addReferenced(all.get(name), all, kept);
            }
        }
    }
}
