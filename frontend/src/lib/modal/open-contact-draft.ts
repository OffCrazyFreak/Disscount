import { openModalUrl } from "@/lib/modal/modal-navigation";
import { getFormDraft, setFormDraft } from "@/utils/browser/local-storage";

// The contact modal restores a saved draft on open, which is how a report arrives prefilled without a new endpoint.
const CONTACT_DRAFT_KEY = "contact";

export function openContactDraft(values: { subject: string; message: string }) {
  const hasDraft =
    Object.keys(getFormDraft(CONTACT_DRAFT_KEY)?.values ?? {}).length > 0;

  // A half-written message of the user's own is never overwritten.
  if (!hasDraft) setFormDraft(CONTACT_DRAFT_KEY, values);

  openModalUrl({ name: "contact" });
}
