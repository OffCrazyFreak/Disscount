import { PLACE_STILL_SCRIPT } from "@/features/map/utils/view/still/place-still-script";

interface IPlaceStillProps {
  /** Only a page that came as HTML runs the script; React never runs one it adds itself. */
  hasScript: boolean;
  /** Whether the map opens elsewhere, so no old square shows beside a missing one. */
  isHidden: boolean;
}

// One object for good, because React writes the HTML again whenever it gets a new one.
const FILLED_BY_SCRIPT = { __html: "" };

/** Holds the squares a script draws around the visitor before React starts; it must sit right inside the still. */
export default function PlaceStill({ hasScript, isHidden }: IPlaceStillProps) {
  return (
    <>
      <div
        suppressHydrationWarning
        hidden={isHidden}
        className="absolute top-1/2 left-1/2"
        dangerouslySetInnerHTML={FILLED_BY_SCRIPT}
      />

      {hasScript && (
        <script dangerouslySetInnerHTML={{ __html: PLACE_STILL_SCRIPT }} />
      )}
    </>
  );
}
