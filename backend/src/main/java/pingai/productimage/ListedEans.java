package pingai.productimage;

import java.time.Duration;
import java.time.LocalDate;
import java.util.List;

import pingai.productimage.ProductImageDtos.ListedEansDto;
import pingai.productimage.catalog.CatalogListing;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Without a transaction on purpose, so a caller waiting for the shared copy holds no database connection. */
@Component
class ListedEans {

    private record Copy(ListedEansDto eans, long readAt) {}

    private final ProductImageSetRepository sets;
    private final long keptForNanos;
    private volatile Copy copy;

    ListedEans(ProductImageSetRepository sets, @Value("${product-images.listed-eans-kept-for:10m}") Duration keptFor) {
        this.sets = sets;
        this.keptForNanos = keptFor.toNanos();
    }

    ListedEansDto current() {
        Copy current = copy;

        return isFresh(current) ? current.eans() : read();
    }

    // One caller reads a new copy while the others wait, instead of each reading its own.
    private synchronized ListedEansDto read() {
        if (isFresh(copy)) return copy.eans();

        LocalDate since = CatalogListing.listedSince(sets.findNewestArchiveDate());
        ListedEansDto eans = new ListedEansDto(since == null ? List.of() : List.copyOf(sets.findListedEans(since)));
        copy = new Copy(eans, System.nanoTime());

        return eans;
    }

    private boolean isFresh(Copy candidate) {
        return candidate != null && System.nanoTime() - candidate.readAt() < keptForNanos;
    }
}
