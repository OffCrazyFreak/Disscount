package pingai.push;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

interface AlertSettingsRepository extends JpaRepository<AlertSettings, UUID> {
}
