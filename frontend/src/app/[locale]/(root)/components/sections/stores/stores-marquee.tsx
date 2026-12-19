import { CSSProperties } from "react";

import LogoRow from "@/app/[locale]/(root)/components/sections/stores/logo-row";
import { storeNamesMap } from "@/constants/name-mappings";

// Time for one logo to pass, so the row keeps its speed however many chains we add.
const SECONDS_PER_LOGO = 1.6;

const loopStyle = {
  "--dis-marquee-duration": `${Object.keys(storeNamesMap).length * SECONDS_PER_LOGO}s`,
} as CSSProperties;

export default function StoresMarquee() {
  return (
    <div className="group/marquee relative overflow-x-clip">
      <div className="flex w-max animate-dis-marquee" style={loopStyle}>
        <LogoRow />
        <LogoRow ariaHidden />
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-background to-transparent" />
    </div>
  );
}
