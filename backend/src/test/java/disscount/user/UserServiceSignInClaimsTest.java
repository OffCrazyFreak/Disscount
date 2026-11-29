package disscount.user;

import java.util.Optional;
import java.util.UUID;

import disscount.user.avatar.AvatarService;
import disscount.user.erasure.ErasureLedgerRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The token's name and image claims come from the user's own better-auth profile, so first login checks both. */
class UserServiceSignInClaimsTest {

    private final UserRepository userRepository = mock(UserRepository.class);
    private final UserProfileCreator profileCreator = mock(UserProfileCreator.class);
    private final UserService userService = new UserService(userRepository, mock(AuthIdentityDao.class),
            profileCreator, mock(ApplicationEventPublisher.class),
            mock(ErasureLedgerRepository.class), mock(AvatarService.class),
            mock(AdminAuditLog.class));

    @Test
    void aValidNameIsSeededTrimmed() {
        assertThat(firstLogin("ana@example.com", "  Ana Anić  ", null).getUsername()).isEqualTo("Ana Anić");
    }

    @Test
    void aNameOutsideTheSettingsRuleFallsBackToTheEmailLocalPart() {
        assertThat(firstLogin("ana@example.com", "A", null).getUsername()).isEqualTo("ana");
        assertThat(firstLogin("ana@example.com", "x".repeat(41), null).getUsername()).isEqualTo("ana");
        assertThat(firstLogin("ana@example.com", "x".repeat(40), null).getUsername()).isEqualTo("x".repeat(40));
    }

    @Test
    void withNoValidNameAtAllTheProfileStartsNameless() {
        assertThat(firstLogin("a@example.com", "B", null).getUsername()).isNull();
        assertThat(firstLogin("y".repeat(41) + "@example.com", null, null).getUsername()).isNull();
    }

    @Test
    void aTakenNameNeverGrowsPastTheMaximumWithItsSuffix() {
        String full = "z".repeat(40);
        when(userRepository.existsByUsername(anyString())).thenReturn(false);
        when(userRepository.existsByUsername(full)).thenReturn(true);

        assertThat(firstLogin("zed@example.com", full, null).getUsername()).isNull();
    }

    @Test
    void anHttpsPictureIsKept() {
        String picture = "https://lh3.googleusercontent.com/a/abc=s96-c";

        assertThat(firstLogin("ana@example.com", "Ana", picture).getImage()).isEqualTo(picture);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "http://example.com/a.png",
            "javascript:alert(1)",
            "data:image/svg+xml;base64,PHN2Zy8+",
            "//example.com/a.png",
            "https://user:secret@example.com/a.png",
            "https:/no-host",
            "not a url"
    })
    void anythingButAPlainHttpsPictureIsDropped(String image) {
        assertThat(firstLogin("ana@example.com", "Ana", image).getImage()).isNull();
    }

    @Test
    void aPictureUrlPastTheCapIsDropped() {
        String atCap = "https://example.com/" + "a".repeat(UserService.MAX_SIGN_IN_IMAGE_LENGTH - 20);
        assertThat(atCap).hasSize(UserService.MAX_SIGN_IN_IMAGE_LENGTH);

        assertThat(firstLogin("ana@example.com", "Ana", atCap).getImage()).isEqualTo(atCap);
        assertThat(firstLogin("ana@example.com", "Ana", atCap + "a").getImage()).isNull();
    }

    private User firstLogin(String email, String name, String image) {
        clearInvocations(profileCreator);
        UUID id = UUID.randomUUID();
        when(userRepository.findById(id)).thenReturn(Optional.empty());

        userService.ensureActiveProfile(id, email, name, image);

        ArgumentCaptor<User> created = ArgumentCaptor.forClass(User.class);
        verify(profileCreator).create(created.capture());
        return created.getValue();
    }
}
