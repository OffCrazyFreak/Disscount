package pingai.user;

import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.shared.errors.BadRequestException;
import pingai.shared.errors.ConflictException;
import pingai.shared.Timestamps;
import pingai.user.erasure.ErasureLedgerEntry;
import pingai.user.erasure.ErasureLedgerRepository;
import pingai.user.avatar.AvatarService;
import org.springframework.context.ApplicationEventPublisher;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class UserService {

    // The only outcome that satisfies the onboarding gate; "skipped:<step>" is progress, not completion.
    private static final String ONBOARDING_COMPLETED = "completed";


    private final UserRepository userRepository;
    private final AuthIdentityDao authIdentityDao;
    private final ApplicationEventPublisher events;
    private final ErasureLedgerRepository erasureLedger;
    private final AvatarService avatarService;
    private final AdminAuditLog adminAudit;

    public Optional<UserDto> findById(UUID id) {
        return userRepository.findById(id)
                .map(this::toDto);
    }

    @Transactional
    public UserDto updateProfile(UUID userId, UserRequest request) {
        User user = userRepository.requireActive(userId);

        String username = request.username();
        if (username != null && !username.equals(user.getUsername())) {
            // Checked here so the answer carries fieldErrors; the unique index catches the race with the same 409.
            if (userRepository.existsByUsername(username)) {
                throw new ConflictException("error.user.usernameTaken");
            }
            user.setUsername(username);
        }

        user.setNotificationsPushEnabledAt(applyToggle(user.getNotificationsPushEnabledAt(), request.notificationsPush()));
        user.setNotificationsEmailEnabledAt(applyToggle(user.getNotificationsEmailEnabledAt(), request.notificationsEmail()));
        user.setNewsletterEnabledAt(applyToggle(user.getNewsletterEnabledAt(), request.newsletter()));
        user.setFeedbackContactEnabledAt(applyToggle(user.getFeedbackContactEnabledAt(), request.feedbackContact()));

        if (request.acquisitionChannel() != null) {
            user.setAcquisitionChannel(request.acquisitionChannel());
        }

        // Only "completed" stamps it and finished is never downgraded, or a slow skipped ping could relock the flow.
        String outcome = request.onboardingOutcome();
        boolean isDowngrade = outcome != null
                && !ONBOARDING_COMPLETED.equals(outcome)
                && ONBOARDING_COMPLETED.equals(user.getOnboardingOutcome());

        if (outcome != null && !isDowngrade) {
            user.setOnboardingOutcome(outcome);
            if (ONBOARDING_COMPLETED.equals(outcome)
                    && user.getOnboardingCompletedAt() == null) {
                user.setOnboardingCompletedAt(Timestamps.nowUtc());
            }
        }

        user = userRepository.save(user);
        return toDto(user);
    }

    private UserDto toDto(User user) {
        return UserDto.from(user, avatarService.imageUrl(user));
    }

    /** null leaves it unchanged, true sets now only if off, preserving the first enable time, and false clears. */
    private LocalDateTime applyToggle(LocalDateTime current, Boolean desired) {
        if (desired == null) {
            return current;
        }
        if (desired) {
            return current != null ? current : Timestamps.nowUtc();
        }
        return null;
    }

    /** The account erasure route: the last live admin is refused, as the admin set may never empty itself. */
    @Transactional
    public void deleteOwnAccount(UUID userId) {
        refuseErasingTheLastAdmin(userId);
        deleteAccount(userId);
    }

    /** Idempotent and fine with no profile, as better-auth's beforeDelete calls it and a refusal blocks deletion. */
    @Transactional
    public void deleteAccount(UUID userId) {
        // Locked so a card write racing the deletion waits and then finds a deleted user.
        userRepository.findByIdForUpdate(userId).ifPresent(user -> {
            user.setUsername(null);
            user.setImage(null);
            // The file itself goes through the AccountErased listener, which queues the user's whole avatar folder.
            user.setAvatarKey(null);
            user.setDeletedAt(Timestamps.nowUtc());
            // Flushed now because the listeners' bulk deletes clear the persistence context, dropping any unsaved change.
            userRepository.saveAndFlush(user);
        });

        // The login still exists here, as Next.js and the replay delete it only once this commits.
        String loginEmail = authIdentityDao.findEmail(userId).orElse(null);
        events.publishEvent(new AccountErased(userId, loginEmail));

        if (!erasureLedger.existsById(userId)) {
            // Flushed so a concurrent deletion's tombstone collides here, where AccountErasureService can catch it.
            erasureLedger.saveAndFlush(new ErasureLedgerEntry(userId, Timestamps.nowUtc()));
        }
    }

    /** The admin list shows every email, so reading it is recorded like an admin action (docs/ADMIN.md, section 8). */
    @PreAuthorize("@adminGuard.isAdmin(#adminUserId)")
    @Transactional
    public List<UserDto> findAllActiveAsAdmin(UUID adminUserId) {
        adminAudit.recordRead(adminUserId, AdminAction.READ_USER_LIST, null);
        return findAllActive();
    }

    private List<UserDto> findAllActive() {
        List<UserDto> dtos = userRepository.findAllByOrderByCreatedAtAsc()
                .stream()
                .map(this::toDto)
                .toList();

        if (dtos.isEmpty()) {
            return dtos;
        }

        // Email and sign-in history live in better-auth's tables, so the admin list fills them: one source of truth.
        Map<UUID, AuthIdentity> identitiesById = authIdentityDao.findByUserIds(dtos.stream().map(UserDto::id).toList());
        return dtos.stream()
                .map(dto -> dto.withIdentity(identitiesById.get(dto.id())))
                .toList();
    }

    /** App data only: Next.js deletes the identity once this commits, so the Spring role never deletes a login. */
    @PreAuthorize("@adminGuard.isAdmin(#adminUserId)")
    @Transactional
    public void deleteUserAsAdmin(UUID targetUserId, UUID adminUserId) {
        if (targetUserId.equals(adminUserId)) {
            throw new BadRequestException("error.user.cannotDeleteSelf");
        }

        // deleteAccount tolerates a missing profile for the deleteUser hook; an admin names a listed or erased user.
        if (!userRepository.existsById(targetUserId) && !erasureLedger.existsById(targetUserId)) {
            throw new BadRequestException("error.user.notFound");
        }

        refuseErasingTheLastAdmin(targetUserId);

        deleteAccount(targetUserId);

        adminAudit.recordUserAction(adminUserId, targetUserId, AdminAction.DELETE_USER);
    }

    @PreAuthorize("@adminGuard.isAdmin(#adminUserId)")
    @Transactional
    public UserDto updateAccountType(UUID userId, AccountType accountType, UUID adminUserId) {
        List<User> admins = lockAdminsBeforeReadingRoles();

        // The target of an admin action, not the caller: the admin's own session is fine, so no 401 here.
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BadRequestException("error.user.notFound"));

        if (user.getAccountType() == AccountType.ADMIN && accountType != AccountType.ADMIN) {
            if (userId.equals(adminUserId)) {
                throw new ConflictException("error.user.cannotDemoteSelf");
            }

            requireAnotherLiveAdmin(admins, userId, "error.user.lastAdmin");
        }

        AccountType previousType = user.getAccountType();

        user.setAccountType(accountType);
        user = userRepository.save(user);

        adminRoleChange(previousType, accountType).ifPresent(action ->
                adminAudit.recordUserAction(adminUserId, userId, action));

        return toDto(user);
    }

    /** Only gaining or losing admin is audited; a change between the other types grants no admin power. */
    private static Optional<AdminAction> adminRoleChange(AccountType from, AccountType to) {
        boolean wasAdmin = from == AccountType.ADMIN;
        boolean isAdmin = to == AccountType.ADMIN;

        if (!wasAdmin && isAdmin) {
            return Optional.of(AdminAction.PROMOTE_TO_ADMIN);
        }

        if (wasAdmin && !isAdmin) {
            return Optional.of(AdminAction.DEMOTE_FROM_ADMIN);
        }

        return Optional.empty();
    }

    private void refuseErasingTheLastAdmin(UUID userId) {
        List<User> admins = lockAdminsBeforeReadingRoles();
        boolean isAdmin = admins.stream().anyMatch(admin -> admin.getId().equals(userId));

        if (isAdmin) {
            requireAnotherLiveAdmin(admins, userId, "error.user.lastAdminDelete");
        }
    }

    /**
     * Every role change and every erasure takes these locks before it reads a role, so each one decides on the
     * others' committed result: two admins removing each other, or a promotion racing an erasure, never both
     * see an admin who is about to go.
     */
    private List<User> lockAdminsBeforeReadingRoles() {
        return userRepository.lockActiveAdmins();
    }

    /** Recovery from zero admins is a manual database update, since the first-signup rule never comes back. */
    private static void requireAnotherLiveAdmin(List<User> admins, UUID userId, String refusal) {
        boolean anotherAdminStays = admins.stream().anyMatch(admin -> !admin.getId().equals(userId));

        if (!anotherAdminStays) {
            throw new ConflictException(refusal);
        }
    }
}
