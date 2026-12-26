package pingai.push.email;

import jakarta.annotation.Nullable;

/**
 * @param isOn whether the person gets the weekly email, null until they chose
 * @param day the day it comes, from 1 for Monday to 7 for Sunday
 */
record EmailDto(@Nullable Boolean isOn, int day) {
}
