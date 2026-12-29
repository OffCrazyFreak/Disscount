package pingai.push;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.net.URI;
import java.util.List;

/** The browser names the address our server will call, so only those of the browser makers' push services pass. */
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = PushServiceAddress.Validator.class)
@interface PushServiceAddress {

    String message() default "not the address of a known push service";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    final class Validator implements ConstraintValidator<PushServiceAddress, String> {

        // Chrome and its test versions; Firefox; Safari; Edge on Windows (docs/PUSH.md).
        private static final List<String> HOSTS = List.of(
                "fcm.googleapis.com", "jmt17.google.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com");

        @Override
        public boolean isValid(String address, ConstraintValidatorContext context) {
            // @NotNull reports a missing one.
            if (address == null) return true;

            URI uri;
            try {
                uri = URI.create(address);
            } catch (IllegalArgumentException notAnAddress) {
                return false;
            }

            return "https".equals(uri.getScheme()) && uri.getPort() == -1 && uri.getUserInfo() == null
                    && uri.getHost() != null && HOSTS.stream().anyMatch(host -> isHost(uri.getHost(), host));
        }

        private static boolean isHost(String host, String known) {
            return known.startsWith(".") ? host.endsWith(known) : host.equals(known);
        }
    }
}
