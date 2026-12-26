package pingai.productimage.jobs;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.zip.GZIPOutputStream;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSetRepository;
import pingai.productimage.openfoodfacts.OffDatabase;
import pingai.productimage.openfoodfacts.OpenFoodFactsClient;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class OffSeedServiceTest {

    private static final String SHARED = "8076800195057";
    private static final String PET_ONLY = "4008429000000";

    private final OpenFoodFactsClient off = mock(OpenFoodFactsClient.class);
    private final ProductImageSetRepository sets = mock(ProductImageSetRepository.class);
    private final OffCandidateWriter candidates = mock(OffCandidateWriter.class);
    private final TransactionTemplate tx = mock(TransactionTemplate.class);
    private final OffSeedService seed = new OffSeedService(off, sets, mock(ProductImageRepository.class), candidates, tx);

    @Test
    void foodWinsASharedBarcode() throws Exception {
        when(sets.findAllEans()).thenReturn(List.of(SHARED, PET_ONLY));
        when(sets.findById(any())).thenReturn(Optional.empty());
        doAnswer(call -> {
            call.<Consumer<Object>>getArgument(0).accept(null);
            return null;
        }).when(tx).executeWithoutResult(any());
        when(off.openProductsExport(OffDatabase.FOOD)).thenReturn(export(SHARED, "front_hr.1"));
        when(off.openProductsExport(OffDatabase.BEAUTY)).thenReturn(export(SHARED, "front_de.4"));
        when(off.openProductsExport(OffDatabase.PRODUCTS)).thenReturn(export(SHARED, "front_en.2"));
        when(off.openProductsExport(OffDatabase.PET_FOOD)).thenReturn(export(PET_ONLY, "front_de.3"));

        seed.seed();

        verify(candidates).upsert(OffDatabase.FOOD, SHARED, "front_hr", "1", "hr");
        verify(candidates).upsert(OffDatabase.PET_FOOD, PET_ONLY, "front_de", "3", "de");
        verifyNoMoreInteractions(candidates);
    }

    @Test
    void aSisterDatabaseThatIsDownKeepsTheLowerRankedOnesFromTakingItsBarcodes() throws Exception {
        when(sets.findAllEans()).thenReturn(List.of(SHARED));
        when(off.openProductsExport(OffDatabase.FOOD)).thenReturn(export(PET_ONLY, "front_hr.1"));
        when(off.openProductsExport(OffDatabase.BEAUTY)).thenThrow(new IOException("down"));

        seed.seed();

        verify(off, never()).openProductsExport(OffDatabase.PRODUCTS);
        verifyNoMoreInteractions(candidates);
    }

    private static InputStream export(String code, String front) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(bytes)) {
            String row = code + "\thttps://images.example.org/" + front + ".400.jpg\n";
            gzip.write(("code\timage_url\n" + row).getBytes(StandardCharsets.UTF_8));
        }
        return new ByteArrayInputStream(bytes.toByteArray());
    }
}
