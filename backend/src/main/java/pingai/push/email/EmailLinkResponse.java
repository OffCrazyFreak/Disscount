package pingai.push.email;

/** @param wasChanged false when it already stood that way, or the account is gone */
record EmailLinkResponse(boolean wasChanged) {
}
