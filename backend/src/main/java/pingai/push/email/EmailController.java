package pingai.push.email;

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
@RequestMapping("/api/email/me")
@RequiredArgsConstructor
@Tag(name = "Email", description = "The weekly email's switch and day")
class EmailController {

    private final EmailSwitchService emailSwitch;

    @Operation(summary = "Get whether the current user gets the weekly email, and on which day")
    @GetMapping
    public ResponseEntity<EmailDto> getEmail(@CurrentUser UUID userId) {
        return ResponseEntity.ok(emailSwitch.emailOf(userId));
    }

    @Operation(summary = "Turn the weekly email on or off for the current user")
    @PutMapping("/switch")
    public ResponseEntity<Void> turn(@CurrentUser UUID userId, @Valid @RequestBody EmailSwitchRequest request) {
        emailSwitch.turn(userId, request);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Set the day the weekly email comes, from 1 for Monday to 7 for Sunday")
    @PutMapping("/day")
    public ResponseEntity<Void> setDay(@CurrentUser UUID userId, @Valid @RequestBody EmailDayRequest request) {
        emailSwitch.setDay(userId, request.day());
        return ResponseEntity.noContent().build();
    }
}
