/** The backend's KeptAnswers.FORM, so Cloudflare never hands this version an answer kept in another form. */
export const PRICE_FORM = "1";

/** Added to a read's address. Only one with both may be answered from Cloudflare's copies. */
export interface IKeptAddress {
  /** The search rebuild the answer belongs to */
  v?: string;
  /** Set only while that rebuild is known to be current */
  f?: typeof PRICE_FORM;
}
