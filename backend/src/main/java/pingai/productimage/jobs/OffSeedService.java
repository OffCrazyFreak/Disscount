package pingai.productimage.jobs;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import pingai.productimage.MainPicker;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSetRepository;
import pingai.productimage.openfoodfacts.OffDatabase;
import pingai.productimage.openfoodfacts.OffExportReader;
import pingai.productimage.openfoodfacts.OffExportReader.Front;
import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@RequiredArgsConstructor
class OffSeedService {

    private static final Logger log = LoggerFactory.getLogger(OffSeedService.class);
    private static final int CHUNK = 500;

    private final OpenFoodFactsClient off;
    private final ProductImageSetRepository sets;
    private final ProductImageRepository images;
    private final OffCandidateWriter candidates;
    private final TransactionTemplate tx;

    public int seed() throws IOException, InterruptedException {
        Set<String> wanted = new HashSet<>(sets.findAllEans());

        Map<String, Found> fronts = new HashMap<>();
        for (OffDatabase database : OffDatabase.values()) {
            try {
                read(database, wanted).forEach((ean, front) -> fronts.putIfAbsent(ean, new Found(database, front)));
            } catch (IOException e) {
                // Food holds nearly all of them; a sister database that is down waits for the next weekly run.
                if (database == OffDatabase.FOOD) throw e;
                log.warn("Skipping the {} photo export this week: {}", database, e.getMessage());
            }
        }

        List<Map.Entry<String, Found>> entries = new ArrayList<>(fronts.entrySet());
        for (int from = 0; from < entries.size(); from += CHUNK) {
            List<Map.Entry<String, Found>> chunk = entries.subList(from, Math.min(entries.size(), from + CHUNK));
            tx.executeWithoutResult(status -> chunk.forEach(e -> apply(e.getKey(), e.getValue())));
        }
        log.info("Open Food Facts seed: {} of {} catalogue EANs have a front photo", fronts.size(), wanted.size());
        return fronts.size();
    }

    private Map<String, Front> read(OffDatabase database, Set<String> wanted) throws IOException, InterruptedException {
        try (InputStream export = off.openProductsExport(database)) {
            return OffExportReader.read(export, wanted);
        }
    }

    void apply(String ean, Found found) {
        Front front = found.front();
        candidates.upsert(found.database(), ean, front.externalKey(), front.rev(), front.lang());
        sets.findById(ean).filter(set -> !set.isPinned()).ifPresent(set -> {
            MainPicker.pick(images.findByEanOrderByCreatedAtAsc(ean)).ifPresent(best -> {
                set.setMainImageId(best.getId());
                sets.save(set);
            });
        });
    }

    record Found(OffDatabase database, Front front) {}
}
