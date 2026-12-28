"use client";

import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";

const LazyInstallInstructionsSheet = dynamic(
  () =>
    loadWindow(
      () => import("@/components/custom/pwa/install-instructions-sheet"),
      { isInAddress: false },
    ),
  { ssr: false },
);

export default LazyInstallInstructionsSheet;
