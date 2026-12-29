package pingai.watchlist;

import pingai.shared.errors.NotFoundException;
import pingai.shared.Timestamps;
import pingai.shared.CanonicalBarcode;
import pingai.shared.errors.UserLimit;
import pingai.user.ActiveUsers;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class WatchlistItemService {

    static final String NOT_FOUND = "error.watchlistItem.notFound";

    private final WatchlistItemRepository watchlistItemRepository;
    private final ActiveUsers activeUsers;

    @Transactional
    public WatchlistItemDto addOrUpdateWatchlist(UUID userId, WatchlistItemRequest request) {
        // Held to commit, so two adds at the cap cannot both count room.
        activeUsers.lockActive(userId);
        String productApiId = CanonicalBarcode.of(request.productApiId());

        Optional<WatchlistItem> existing = watchlistItemRepository
                .findByProductApiIdAndWatchType(productApiId, request.watchType(), userId);
        
        if (existing.isPresent()) {
            WatchlistItem watchlistItem = existing.get();
            watchlistItem.setThresholdValue(request.thresholdValue());
            WatchlistItem saved = watchlistItemRepository.save(watchlistItem);
            return WatchlistItemDto.from(saved);
        }

        return create(userId, UUID.randomUUID(), productApiId, request);
    }

    /**
     * Keeps the one live watch per product and type: when another id already holds it, that row answers and the
     * device swaps its id. A deleted id answers 404, so a replay never revives a removed watch.
     */
    @PreAuthorize("@watchlistGuard.mayWriteItem(#userId, #id)")
    @Transactional
    public WatchlistItemDto saveWatchlistItem(UUID userId, UUID id, WatchlistItemRequest request) {
        activeUsers.lockActive(userId);
        if (watchlistItemRepository.isDeleted(id)) {
            throw new NotFoundException(NOT_FOUND);
        }

        String productApiId = CanonicalBarcode.of(request.productApiId());
        Optional<WatchlistItem> sameWatch = watchlistItemRepository
                .findByProductApiIdAndWatchType(productApiId, request.watchType(), userId);
        Optional<WatchlistItem> sameId = watchlistItemRepository.findById(id);
        if (sameId.isPresent() && !sameId.get().getUserId().equals(userId)) {
            throw new NotFoundException(NOT_FOUND);
        }

        WatchlistItem item = sameWatch.or(() -> sameId).orElse(null);
        if (item == null) {
            return create(userId, id, productApiId, request);
        }

        item.setProductApiId(productApiId);
        item.setWatchType(request.watchType());
        item.setThresholdValue(request.thresholdValue());
        return WatchlistItemDto.from(watchlistItemRepository.save(item));
    }

    private WatchlistItemDto create(UUID userId, UUID id, String productApiId, WatchlistItemRequest request) {
        UserLimit.WATCHLIST_ITEMS.requireRoomFor(watchlistItemRepository.countActiveByUserId(userId), 1);

        WatchlistItem watchlistItem = WatchlistItem.builder()
                .id(id)
                .userId(userId)
                .productApiId(productApiId)
                .watchType(request.watchType())
                .thresholdValue(request.thresholdValue())
                .build();

        WatchlistItem saved = watchlistItemRepository.save(watchlistItem);
        return WatchlistItemDto.from(saved);
    }

    public List<WatchlistItemDto> getUserWatchlist(UUID userId) {
        return watchlistItemRepository.findByUserId(userId)
                .stream()
                .map(WatchlistItemDto::from)
                .collect(Collectors.toList());
    }

    @PreAuthorize("@watchlistGuard.ownsItem(#userId, #id)")
    @Transactional
    public void removeFromWatchlist(UUID id, UUID userId) {
        WatchlistItem watchlistItem = watchlistItemRepository.findIncludingDeletedByIdAndUserId(id, userId)
                .orElseThrow(() -> new NotFoundException(NOT_FOUND));

        if (watchlistItem.getDeletedAt() == null) {
            watchlistItem.setDeletedAt(Timestamps.nowUtc());
            watchlistItemRepository.save(watchlistItem);
        }
    }

    public List<WatchlistItemDto> getWatchlistItemsByProductApiId(UUID userId, String productApiId) {
        List<WatchlistItem> watchlistItems = watchlistItemRepository
                .findByProductApiId(CanonicalBarcode.of(productApiId), userId);

        return watchlistItems.stream()
                .map(WatchlistItemDto::from)
                .collect(Collectors.toList());
    }
}
