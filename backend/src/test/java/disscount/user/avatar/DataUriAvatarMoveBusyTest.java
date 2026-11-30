package disscount.user.avatar;

import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import disscount.shared.photo.FakePhotoStore;
import disscount.shared.photo.PhotoDecodeLimiter;
import disscount.shared.photo.PhotoValidator;
import disscount.shared.photo.TestImages;
import disscount.user.User;
import disscount.user.UserRepository;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** With every decode permit taken, an avatar waits for the next run instead of being dropped as unreadable. */
class DataUriAvatarMoveBusyTest {

    private final UserRepository users = mock(UserRepository.class);
    private final AvatarWriter writer = mock(AvatarWriter.class);
    private final FakePhotoStore store = new FakePhotoStore();
    private final PhotoDecodeLimiter noPermits = new PhotoDecodeLimiter(0, Duration.ZERO);
    private final DataUriAvatarMove move = new DataUriAvatarMove(users, writer, new PhotoValidator(noPermits), noPermits,
            mock(AvatarCleanupService.class), store);

    @ParameterizedTest
    @ValueSource(strings = {"jpeg", "png"})
    void aBusyDecoderLeavesTheAvatarForTheNextRun(String format) {
        byte[] image = format.equals("png") ? TestImages.png(64, 64) : TestImages.jpeg(64, 64);
        String dataUri = "data:image/" + format + ";base64," + Base64.getEncoder().encodeToString(image);
        UUID id = UUID.randomUUID();
        store.enabled = true;
        when(users.findIdsWithDataUriImageAfter(any(), any())).thenReturn(List.of(id), List.of());
        when(users.findById(id)).thenReturn(Optional.of(User.builder().id(id).image(dataUri).build()));

        assertThat(move.moveAll()).isZero();

        verify(writer, never()).dropUnreadable(eq(id), any());
        assertThat(store.objects).isEmpty();
    }
}
