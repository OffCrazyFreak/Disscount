import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import UnsubscribePanel from "@/app/[locale]/unsubscribe/components/unsubscribe-panel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("unsubscribe");

  return {
    title: t("title"),
    alternates: null,
    robots: { index: false, follow: false },
  };
}

/** Reached from the link in a weekly email, without signing in (docs/EMAIL.md). */
export default function UnsubscribePage() {
  return (
    <div className="m-2 flex min-h-[70dvh] items-center justify-center">
      <UnsubscribePanel />
    </div>
  );
}
