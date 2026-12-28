package pingai.push;

import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import pingai.shared.CurrentUser;
import pingai.shared.errors.BadRequestException;

@RestController
@RequestMapping("/api/push/me")
@RequiredArgsConstructor
@Tag(name = "Push", description = "The account's push switch and hour, and the browsers that get the messages")
class PushController {

    // Shared with frontend/src/lib/auth/index.ts, which signs the token.
    static final String SESSION_CLAIM = "sid";

    private final PushService push;

    @Operation(summary = "Get the key a browser signs up with, the current user's switch and hour, and whether this browser is saved")
    @GetMapping
    public ResponseEntity<PushDto> getPush(@CurrentUser UUID userId, @AuthenticationPrincipal Jwt token) {
        return ResponseEntity.ok(push.pushOf(userId, sessionOf(token)));
    }

    @Operation(summary = "Save this browser; with a choice it turns push on for the account, without one it changes nothing while push is off")
    @PutMapping("/device")
    public ResponseEntity<Void> saveDevice(
            @CurrentUser UUID userId, @AuthenticationPrincipal Jwt token, @Valid @RequestBody SubscriptionRequest request) {
        push.saveDevice(userId, sessionOf(token), request);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Forget this browser before signing out; the account's switch stays as it is")
    @DeleteMapping("/device")
    public ResponseEntity<Void> forgetDevice(@CurrentUser UUID userId, @AuthenticationPrincipal Jwt token) {
        push.forgetDevice(userId, sessionOf(token));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Forget every other browser of the current user, for signing out the other devices")
    @DeleteMapping("/other-devices")
    public ResponseEntity<Void> forgetOtherDevices(@CurrentUser UUID userId, @AuthenticationPrincipal Jwt token) {
        push.forgetOtherDevices(userId, sessionOf(token));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Turn push off for the account, on every browser")
    @PostMapping("/off")
    public ResponseEntity<Void> turnOff(@CurrentUser UUID userId, @Valid @RequestBody TurnOffRequest request) {
        push.turnOff(userId, request);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Set the hour, from 8 to 21 in Croatia, at which the current user gets their push")
    @PutMapping("/hour")
    public ResponseEntity<Void> setHour(@CurrentUser UUID userId, @Valid @RequestBody PushHourRequest request) {
        push.setHour(userId, request.hour());
        return ResponseEntity.noContent().build();
    }

    private static UUID sessionOf(Jwt token) {
        String session = token.getClaimAsString(SESSION_CLAIM);
        if (session == null) throw new BadRequestException("The token names no session");

        return UUID.fromString(session);
    }
}
