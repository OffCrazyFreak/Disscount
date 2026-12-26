package pingai.productimage.jobs;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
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

        // Each database is saved before the next is read, so a sister export that stalls never holds back food.
        Set<String> found = new HashSet<>();
        for (OffDatabase database : OffDatabase.values()) {
            try {
                Map<String, Front> fronts = read(database, wanted);
                fronts.keySet().removeAll(found);
                save(database, fronts);
                found.addAll(fronts.keySet());
            } catch (IOException e) {
                // Food holds nearly all of them; a sister database that is down waits for the next weekly run.
                if (database == OffDatabase.FOOD) throw e;
                // The ones after it rank lower, and must not take its barcodes while it cannot be read.
                log.warn("Stopping at the {} photo export until next week: {}", database, e.getMessage());
                break;
            }
        }

        log.info("Open Food Facts seed: {} of {} catalogue EANs have a front photo", found.size(), wanted.size());
        return found.size();
    }

    private void save(OffDatabase database, Map<String, Front> fronts) {
        List<Map.Entry<String, Front>> entries = new ArrayList<>(fronts.entrySet());
        for (int from = 0; from < entries.size(); from += CHUNK) {
            List<Map.Entry<String, Front>> chunk = entries.subList(from, Math.min(entries.size(), from + CHUNK));
            tx.executeWithoutResult(status -> chunk.forEach(e -> apply(database, e.getKey(), e.getValue())));
        }
    }

    private Map<String, Front> read(OffDatabase database, Set<String> wanted) throws IOException, InterruptedException {
        try (InputStream export = off.openProductsExport(database)) {
            return OffExportReader.read(export, wanted);
        }
    }

    void apply(OffDatabase database, String ean, Front front) {
        candidates.upsert(database, ean, front.externalKey(), front.rev(), front.lang());
        sets.findById(ean).filter(set -> !set.isPinned()).ifPresent(set -> {
            MainPicker.pick(images.findByEanOrderByCreatedAtAsc(ean)).ifPresent(best -> {
                set.setMainImageId(best.getId());
                sets.save(set);
            });
        });
    }
}
