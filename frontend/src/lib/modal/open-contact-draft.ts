import { openModalUrl } from "@/lib/modal/modal-navigation";
import { getFormDraft, setFormDraft } from "@/utils/browser/local-storage";

// The contact modal restores a saved draft on open, which is how a report arrives prefilled without a new endpoint.
const CONTACT_DRAFT_KEY = "contact";
const LAST_PREFILL_KEY = "contact-prefill";

export function openContactDraft(values: { subject: string; message: string }) {
  const draft = getFormDraft(CONTACT_DRAFT_KEY)?.values ?? {};
  const prefill = getFormDraft(LAST_PREFILL_KEY)?.values ?? {};

  // Closing the form saves an untouched report as a draft, which the next report may replace.
  const hasOwnWords = (["subject", "message"] as const).some(
    (field) => draft[field] && draft[field] !== prefill[field],
  );

  // A half-written message of the user's own is never overwritten.
  if (!hasOwnWords) {
    setFormDraft(CONTACT_DRAFT_KEY, { ...draft, ...values });
    setFormDraft(LAST_PREFILL_KEY, values);
  }

  openModalUrl({ name: "contact" });
}
