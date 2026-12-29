package pingai.productimage;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import pingai.productimage.ProductImageDtos.ListedEansDto;
import pingai.productimage.ProductImageDtos.ProductImagesDto;
import pingai.productimage.ProductImageDtos.ProductThumbnailsDto;
import pingai.shared.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/products")
@RequiredArgsConstructor
@Tag(name = "Product Images", description = "Product photos: public reads, user uploads and reports")
class ProductImageController {

    private final ProductImageQueryService queries;
    private final ProductImageWriteService writes;
    private final ListedEans listed;

    @Operation(summary = "Photos shown for a product, main photo first")
    @GetMapping("/{ean}/images")
    public ResponseEntity<ProductImagesDto> images(@PathVariable String ean) {
        // no-cache keeps a just-made admin change visible; the files themselves are cached for a year.
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(queries.forProduct(ean));
    }

    @Operation(summary = "Main photo thumbnails for up to 100 EANs, comma separated")
    @GetMapping("/images/thumbnails")
    public ResponseEntity<ProductThumbnailsDto> thumbnails(@RequestParam String eans) {
        List<String> list = Arrays.stream(eans.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(queries.thumbnails(list));
    }

    @Operation(summary = "EANs priced in a catalogue archive of the last 14 days, for the sitemap")
    @GetMapping("/catalog/eans")
    public ResponseEntity<ListedEansDto> listedEans() {
        // The catalogue refreshes once a day, so an hour of caching costs nothing.
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic()).body(listed.current());
    }

    @Operation(summary = "Upload a product photo (multipart field: photo, JPEG)")
    @PostMapping(value = "/{ean}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ProductImagesDto> upload(
            @CurrentUser UUID userId,
            @PathVariable String ean,
            @RequestPart("photo") MultipartFile photo) {
        return ResponseEntity.ok(writes.upload(userId, ean, photo));
    }

    @Operation(summary = "Report a product photo")
    @PostMapping("/images/{imageId}/report")
    public ResponseEntity<Void> report(@CurrentUser UUID userId, @PathVariable UUID imageId) {
        writes.report(userId, imageId);
        return ResponseEntity.noContent().build();
    }
}
