package pingai.push;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface AlertSettingsRepository extends JpaRepository<AlertSettings, UUID> {

    /** Everybody has settings; no row only means that nothing was chosen yet. */
    default AlertSettings of(UUID userId) {
        return findById(userId).orElseGet(() -> AlertSettings.notChosen(userId));
    }
}
