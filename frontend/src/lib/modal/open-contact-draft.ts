import { openModalUrl } from "@/lib/modal/modal-navigation";
import { getFormDraft, setFormDraft } from "@/utils/browser/local-storage";

// The contact modal restores a saved draft on open, which is how a report arrives prefilled without a new endpoint.
const CONTACT_DRAFT_KEY = "contact";
const LAST_PREFILL_KEY = "contact-prefill";

export function openContactDraft(values: { subject: string; message: string }) {
  const draft = getFormDraft(CONTACT_DRAFT_KEY)?.values ?? {};
  const prefill = getFormDraft(LAST_PREFILL_KEY)?.values ?? {};

  // Closing the form saves an untouched report as a draft, which the next report may replace.
  const hasOwnWords =
    Boolean(draft.subject || draft.message) &&
    (draft.subject !== prefill.subject || draft.message !== prefill.message);

  // A half-written message of the user's own is never overwritten.
  if (!hasOwnWords) {
    setFormDraft(CONTACT_DRAFT_KEY, { ...draft, ...values });
    // Never expires, as reopening the form restarts the draft's 24h clock but not this one.
    setFormDraft(LAST_PREFILL_KEY, values, Number.MAX_SAFE_INTEGER);
  }

  openModalUrl({ name: "contact" });
}
