package disscount.user;

import disscount.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** PATCH /api/users/me as the settings form and the onboarding wizard send it. */
class UserProfileUpdateTest extends FullStackTest {

    private ResultActions update(User user, String body) throws Exception {
        return mvc.perform(patch("/api/users/me").with(as(user)).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    // newUser names run past the 40 characters the form allows, so these get a short unique one.
    private User withShortName(User user) {
        user.setUsername("u" + UUID.randomUUID().toString().substring(0, 12));
        return users.save(user);
    }

    private User stored(User user) {
        return users.findById(user.getId()).orElseThrow();
    }

    @Test
    void aUsernameSomeoneElseHasIs409AndKeepsTheOldName() throws Exception {
        User taken = withShortName(newUser("taken"));
        User caller = withShortName(newUser("caller"));

        update(caller, "{\"username\":\"" + taken.getUsername() + "\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.user.usernameTaken"));

        assertThat(stored(caller).getUsername()).isEqualTo(caller.getUsername());
    }

    @Test
    void savingYourOwnUsernameAgainIsNoConflict() throws Exception {
        User caller = withShortName(newUser("caller"));

        update(caller, "{\"username\":\"" + caller.getUsername() + "\"}").andExpect(status().isOk());
    }

    @Test
    void anAccountTypeInTheBodyIsIgnored() throws Exception {
        User caller = newUser("caller");

        update(caller, "{\"accountType\":\"ADMIN\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountType").value("CONSUMER"));

        assertThat(stored(caller).getAccountType()).isEqualTo(AccountType.CONSUMER);
    }

    @Test
    void aToggleKeepsItsFirstEnableTimeAndFalseClearsIt() throws Exception {
        User caller = newUser("caller");

        update(caller, "{\"newsletter\":true}").andExpect(status().isOk());
        LocalDateTime firstEnabled = stored(caller).getNewsletterEnabledAt();
        update(caller, "{\"newsletter\":true}").andExpect(status().isOk());

        assertThat(firstEnabled).isNotNull();
        assertThat(stored(caller).getNewsletterEnabledAt()).isEqualTo(firstEnabled);

        update(caller, "{\"newsletter\":false}").andExpect(status().isOk());

        assertThat(stored(caller).getNewsletterEnabledAt()).isNull();
    }

    @Test
    void anAbsentToggleIsLeftAsItWas() throws Exception {
        User caller = newUser("caller");
        update(caller, "{\"notificationsPush\":true,\"notificationsEmail\":false}").andExpect(status().isOk());

        update(caller, "{\"feedbackContact\":true}").andExpect(status().isOk());

        assertThat(stored(caller).getNotificationsPushEnabledAt()).isNotNull();
        assertThat(stored(caller).getNotificationsEmailEnabledAt()).isNull();
    }

    @Test
    void completingOnboardingStampsItOnceAndALateSkipCannotUndoIt() throws Exception {
        User caller = newUser("caller");

        update(caller, "{\"onboardingOutcome\":\"completed\"}").andExpect(status().isOk());
        LocalDateTime completedAt = stored(caller).getOnboardingCompletedAt();
        update(caller, "{\"onboardingOutcome\":\"skipped:2\"}").andExpect(status().isOk());
        update(caller, "{\"onboardingOutcome\":\"completed\"}").andExpect(status().isOk());

        assertThat(completedAt).isNotNull();
        assertThat(stored(caller).getOnboardingOutcome()).isEqualTo("completed");
        assertThat(stored(caller).getOnboardingCompletedAt()).isEqualTo(completedAt);
    }

    @Test
    void aSkipBeforeCompletingIsRecordedWithoutACompletionTime() throws Exception {
        User caller = newUser("caller");

        update(caller, "{\"onboardingOutcome\":\"skipped:3\"}").andExpect(status().isOk());

        assertThat(stored(caller).getOnboardingOutcome()).isEqualTo("skipped:3");
        assertThat(stored(caller).getOnboardingCompletedAt()).isNull();
    }
}
