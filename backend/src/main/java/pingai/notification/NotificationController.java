package pingai.notification;

import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import pingai.shared.CurrentUser;

@RestController
@RequestMapping("/api/notifications/me")
@RequiredArgsConstructor
@Tag(name = "Notifications", description = "What the bell shows, and the prices of the user's watched products")
class NotificationController {

    private final BellService bell;

    @Operation(summary = "Get the current user's running offers and the prices of their watched products")
    @GetMapping
    public ResponseEntity<BellDto> getBell(@CurrentUser UUID userId) {
        return ResponseEntity.ok(bell.bellOf(userId));
    }

    @Operation(summary = "Mark the given news of the current user as seen; newer news of the same row stays new, and ids of anyone else change nothing")
    @PutMapping("/seen")
    public ResponseEntity<Void> markSeen(@CurrentUser UUID userId, @Valid @RequestBody SeenRequest request) {
        bell.markSeen(userId, request.news());
        return ResponseEntity.noContent().build();
    }
}
