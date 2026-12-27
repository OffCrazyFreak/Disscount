package pingai.price.search;

import pingai.price.PriceDtos.CategoriesDto;
import pingai.price.PriceDtos.CategoryProductsDto;
import pingai.price.PriceDtos.FirstProductsDto;
import pingai.price.PriceDtos.ProductTaxonomyDto;
import pingai.price.PricePageSlots;
import pingai.price.search.ProductSearchService.SearchSort;
import pingai.shared.errors.BadRequestException;
import pingai.shared.errors.NotFoundException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Category pages for the Next server over the internal network (price platform plan, step 5, PR 7). */
@RestController
@RequestMapping("/v1")
@Tag(name = "Prices", description = "Current store prices from the daily cijene.dev archives")
class CategoryController {

    // Deep enough for the largest aisle at the default page size, shallow enough to keep an offset cheap.
    static final int MAX_PAGE = 2_500;

    static final int MAX_FIRST_PRODUCTS = 10;

    private final CategoryService categories;

    private final PricePageSlots slots;

    CategoryController(CategoryService categories, PricePageSlots slots) {
        this.categories = categories;
        this.slots = slots;
    }

    @Operation(summary = "Every aisle with its product types and how many products each lists")
    @GetMapping("/categories")
    public ResponseEntity<CategoriesDto> categories() {
        return ResponseEntity.ok().cacheControl(ProductSearchController.FIVE_MINUTES).body(slots.plainReads.run(categories::categories));
    }

    @Operation(summary = "An aisle's products, or one of its types', sold in most chains first")
    @GetMapping("/categories/{aisle}/products")
    public ResponseEntity<CategoryProductsDto> products(
            @Parameter(description = "Aisle id") @PathVariable String aisle,
            @Parameter(description = "Product type id within the aisle") @RequestParam(required = false) String type,
            @Parameter(description = "best, price_asc, price_desc, unit_price or name") @RequestParam(defaultValue = "best") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "24") int size) {
        if (page < 0 || page > MAX_PAGE || size < 1 || size > ProductSearchController.MAX_PAGE_SIZE) {
            throw new BadRequestException("error.category.page");
        }

        SearchSort order = ProductSearchController.sort(sort);
        CategoryProductsDto products = slots.categoryPage(page)
                .run(() -> categories.products(aisle, type, order, page, size))
                .orElseThrow(() -> new NotFoundException("error.category.notFound"));

        return ResponseEntity.ok().cacheControl(ProductSearchController.FIVE_MINUTES).body(products);
    }

    @Operation(summary = "Every aisle's first products in one answer, sold in most chains first")
    @GetMapping("/categories/first-products")
    public ResponseEntity<FirstProductsDto> firstProducts(@RequestParam(defaultValue = "2") int size) {
        if (size < 1 || size > MAX_FIRST_PRODUCTS) throw new BadRequestException("error.category.page");

        FirstProductsDto products = slots.categoryPage(0).run(() -> categories.firstProducts(size));

        return ResponseEntity.ok().cacheControl(ProductSearchController.FIVE_MINUTES).body(products);
    }

    @Operation(summary = "The aisle and type whose category page lists a product")
    @GetMapping("/products/{key}/category")
    public ResponseEntity<ProductTaxonomyDto> productCategory(@PathVariable String key) {
        ProductTaxonomyDto category = slots.plainReads.run(() -> categories.productCategory(key))
                .orElseThrow(() -> new NotFoundException("error.category.productNotPlaced"));

        return ResponseEntity.ok().cacheControl(ProductSearchController.FIVE_MINUTES).body(category);
    }
}
