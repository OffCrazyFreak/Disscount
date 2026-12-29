import { DirectoryStoreDto } from "@/lib/api/schemas";
import { openContactDraft } from "@/lib/modal/open-contact-draft";
import { getChainLabel, getLocationLabel } from "@/utils/format/labels";

interface ILocationReportCopy {
  subject: string;
  /** Builds the message from the store's name and its chain:code id. */
  message: (store: string, id: string) => string;
}

export function openLocationReport(
  store: DirectoryStoreDto,
  copy: ILocationReportCopy,
) {
  const place = [store.address, getLocationLabel(store.city)]
    .filter(Boolean)
    .join(", ");

  openContactDraft({
    subject: copy.subject,
    message: copy.message(
      `${getChainLabel(store.chain)}, ${place}`,
      `${store.chain}:${store.code}`,
    ),
  });
}
