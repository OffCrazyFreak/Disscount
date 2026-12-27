import { toast } from "sonner";

import { noteRefusalsTold } from "@/lib/offline/queue/sending/refusal-count";

/** Stays until closed, because a refused photo is dropped and nothing else will say it. */
export function toastLostPhoto(message: string) {
  toast.error(message, { duration: Infinity, closeButton: true });
  noteRefusalsTold(1);
}
