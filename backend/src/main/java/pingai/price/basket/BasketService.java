package pingai.price.basket;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.OfferDto;
import pingai.price.PriceDtos.OfferStoreDto;
import pingai.price.PriceDtos.OffersDto;
import pingai.price.PriceService;
import pingai.price.basket.BasketDtos.BasketItemRequest;
import pingai.price.basket.BasketDtos.BasketLineDto;
import pingai.price.basket.BasketDtos.BasketPlanDto;
import pingai.price.basket.BasketDtos.BasketPlanRequest;
import pingai.price.basket.BasketDtos.BasketSplitDto;
import pingai.price.basket.BasketDtos.BasketStopDto;
import pingai.price.basket.BasketDtos.BasketStoreDto;
import pingai.price.basket.BasketPlanner.Split;
import pingai.price.basket.BasketPlanner.StorePrices;
import pingai.shared.CanonicalBarcode;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;

/** Prices a whole list in every store near a position and plans it over one store or two (#277). */
@Service
@EnableConfigurationProperties(BasketProperties.class)
class BasketService {

    static final int MAX_ITEMS = 100;

    private record StoreKey(String chain, String code) {}

    private record Store(String chain, OfferStoreDto store, Long[] unitCents) {}

    private final PriceService prices;
    private final BasketProperties properties;
    private final BasketPlanner planner;

    BasketService(PriceService prices, BasketProperties properties) {
        this.prices = prices;
        this.properties = properties;
        this.planner = new BasketPlanner(properties.splitMinSavingCents(), properties.splitMinSavingPercent());
    }

    BasketPlanDto plan(BasketPlanRequest request) {
        Map<String, BigDecimal> amounts = amounts(request.items());
        List<String> keys = List.copyOf(amounts.keySet());

        var near = new PriceService.Near(request.lat(), request.lon(), request.radiusKm());
        OffersDto offers = prices.offers(keys, request.chains() == null ? List.of() : request.chains(), null, near);
        List<Store> stores = nearestStores(offers.items(), keys);

        Map<String, Store> byId = new HashMap<>();
        List<StorePrices> lines = new ArrayList<>();
        for (Store store : stores) {
            String id = store.chain() + ":" + store.store().code();
            byId.put(id, store);
            lines.add(new StorePrices(id, store.store().distanceKm(), lineCents(store.unitCents(), keys, amounts)));
        }

        BasketPlanner.Plan plan = planner.plan(lines);
        List<BasketStoreDto> ranked = plan.ranked().stream().limit(properties.shownStores())
                .map(line -> storeDto(byId.get(line.storeId()), line, keys)).toList();

        return new BasketPlanDto(keys.size(), ranked, splitDto(plan.split(), byId, keys), offers.meta());
    }

    // One amount per product, in decimal so 0.01 and 0.06 add up to 0.07 and not 0.06999...
    static Map<String, BigDecimal> amounts(List<BasketItemRequest> items) {
        Map<String, BigDecimal> amounts = new LinkedHashMap<>();
        for (BasketItemRequest item : items) {
            amounts.merge(CanonicalBarcode.of(item.key()), BigDecimal.valueOf(item.amount()), BigDecimal::add);
        }
        return amounts;
    }

    // Each store's lowest price per asked key, for the maxStores nearest stores that carry any of them.
    private List<Store> nearestStores(List<OfferDto> offers, List<String> keys) {
        Map<String, Integer> index = new HashMap<>();
        for (int i = 0; i < keys.size(); i++) index.put(keys.get(i), i);

        Map<StoreKey, Store> stores = new LinkedHashMap<>();
        for (OfferDto offer : offers) {
            Store store = stores.computeIfAbsent(new StoreKey(offer.chain(), offer.store().code()),
                    key -> new Store(offer.chain(), offer.store(), new Long[keys.size()]));
            int i = index.get(offer.productKey());
            long cents = lowest(offer);
            if (store.unitCents()[i] == null || cents < store.unitCents()[i]) store.unitCents()[i] = cents;
        }

        return stores.values().stream()
                .sorted(Comparator.comparingDouble((Store store) -> store.store().distanceKm()))
                .limit(properties.maxStores())
                .toList();
    }

    private static long lowest(OfferDto offer) {
        long regular = offer.regularPrice().amountCents();
        return offer.specialPrice() == null ? regular : Math.min(regular, offer.specialPrice().amountCents());
    }

    private static Long[] lineCents(Long[] unitCents, List<String> keys, Map<String, BigDecimal> amounts) {
        Long[] lines = new Long[unitCents.length];
        for (int i = 0; i < unitCents.length; i++) {
            if (unitCents[i] != null) lines[i] = cents(unitCents[i], amounts.get(keys.get(i)));
        }
        return lines;
    }

    // Decimal, so 0.29 kg at 0.50 EUR is 15 cents as on a receipt; doubles give 14.4999... and round down.
    static long cents(long unitCents, BigDecimal amount) {
        return BigDecimal.valueOf(unitCents).multiply(amount)
                .setScale(0, RoundingMode.HALF_UP).longValueExact();
    }

    private static BasketStoreDto storeDto(Store store, StorePrices line, List<String> keys) {
        List<BasketLineDto> lines = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        for (int i = 0; i < keys.size(); i++) {
            if (line.lineCents()[i] == null) missing.add(keys.get(i));
            else lines.add(new BasketLineDto(keys.get(i), euro(store.unitCents()[i]), euro(line.lineCents()[i])));
        }

        return new BasketStoreDto(store.chain(), store.store(), line.itemsFound(), euro(line.totalCents()), lines, missing);
    }

    private static BasketSplitDto splitDto(Split split, Map<String, Store> byId, List<String> keys) {
        if (split == null) return null;

        List<String> firstKeys = new ArrayList<>();
        List<String> secondKeys = new ArrayList<>();
        long firstCents = 0;
        long secondCents = 0;
        for (int i = 0; i < keys.size(); i++) {
            if (!split.onBasket()[i]) continue;
            if (split.atFirst()[i]) {
                firstKeys.add(keys.get(i));
                firstCents += split.first().lineCents()[i];
            } else {
                secondKeys.add(keys.get(i));
                secondCents += split.second().lineCents()[i];
            }
        }

        Store first = byId.get(split.first().storeId());
        Store second = byId.get(split.second().storeId());
        long single = split.totalCents() + split.savingCents();
        double percent = Math.round(1000.0 * split.savingCents() / single) / 10.0;

        return new BasketSplitDto(List.of(
                new BasketStopDto(first.chain(), first.store(), firstKeys, euro(firstCents)),
                new BasketStopDto(second.chain(), second.store(), secondKeys, euro(secondCents))),
                euro(split.totalCents()), euro(split.savingCents()), percent);
    }

    private static MoneyDto euro(long cents) {
        return new MoneyDto(cents, "EUR");
    }
}
