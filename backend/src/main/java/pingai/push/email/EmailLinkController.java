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

/** For the web app alone, which has checked a link or Resend's report and signs for the account it names (SecurityConfig). */
@RestController
@RequestMapping("/api/email/link")
@RequiredArgsConstructor
@Tag(name = "Email", description = "The weekly email's switch, changed by someone who is not signed in")
class EmailLinkController {

    private final EmailSwitchService emailSwitch;

    @Operation(summary = "Check that the account still accepts weekly email just before sending")
    @GetMapping("/enabled")
    public boolean enabled(@CurrentUser UUID userId) {
        return emailSwitch.canSend(userId);
    }

    @Operation(summary = "Turn the weekly email on or off from a link in it, or off because the address takes no mail")
    @PutMapping("/switch")
    public ResponseEntity<EmailLinkResponse> turn(@CurrentUser UUID userId, @Valid @RequestBody EmailLinkRequest request) {
        return ResponseEntity.ok(new EmailLinkResponse(emailSwitch.turnByLink(userId, request)));
    }
}
