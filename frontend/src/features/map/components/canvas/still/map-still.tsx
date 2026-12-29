import PlaceStill from "@/features/map/components/canvas/still/place-still";
import { useOnceInBrowser } from "@/features/map/hooks/canvas/use-once-in-browser";
import { MAP_DATA_CREDIT } from "@/features/map/utils/canvas/map-attribution";
import {
  CROATIA_ASPECT,
  CROATIA_STILL_SCALE,
} from "@/features/map/utils/view/still/croatia-still";
import { ipLocationOfThisVisit } from "@/features/map/utils/view/ip-location";
import {
  STILL_FOLDER,
  stillTilesAround,
} from "@/features/map/utils/view/still/still-tiles";
import type { ILatLon } from "@/utils/geo/distance";

const HIDDEN_BELOW = {
  phone: "",
  tablet: "max-[430px]:hidden",
  laptop: "max-lg:hidden",
  wide: "max-2xl:hidden",
};

interface IMapStillProps {
  view: (ILatLon & { zoom: number }) | null;
}

function hasSharedView() {
  return window.location.hash.startsWith("#map=");
}

/** A ready picture of where the map opens, shown until the real one has drawn itself. */
export default function MapStill({ view }: IMapStillProps) {
  // Once, because the map writes its own view into the address later.
  const opensElsewhere = useOnceInBrowser(hasSharedView, false);
  const drawnPlace = useOnceInBrowser(ipLocationOfThisVisit, null);
  const isFromServer = useOnceInBrowser(() => false, true);

  return (
    <div
      aria-hidden="true"
      hidden={opensElsewhere}
      suppressHydrationWarning
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#f2f3f0] [container-type:size]"
    >
      {/* Under the picture below, so nothing blinks when React draws the same squares again. */}
      <PlaceStill
        hasScript={isFromServer}
        isHidden={
          view !== null &&
          (view.lat !== drawnPlace?.lat || view.lon !== drawnPlace.lon)
        }
      />

      {view ? (
        <div className="absolute top-1/2 left-1/2">
          {stillTilesAround(view).map(
            ({ url, screen, onlyTall, left, top, size }) => {
              const place = { left, top, width: size, height: size };

              // An image is found while the page still loads; the rest are backgrounds, which a hidden box never loads.
              return screen === "phone" && !onlyTall ? (
                // eslint-disable-next-line @next/next/no-img-element -- already the exact size and format
                <img
                  key={url}
                  src={url}
                  alt=""
                  fetchPriority="high"
                  className="absolute max-w-none"
                  style={place}
                />
              ) : (
                <div
                  key={url}
                  className={`absolute bg-cover ${HIDDEN_BELOW[screen]} ${onlyTall ? "[@media(max-height:960px)]:hidden" : ""}`}
                  style={{ ...place, backgroundImage: `url(${url})` }}
                />
              );
            },
          )}
        </div>
      ) : (
        <div
          className="absolute top-1/2 left-1/2 -translate-1/2 bg-cover in-data-placed:hidden"
          style={{
            width: `calc(min(100cqw, 100cqh * ${CROATIA_ASPECT}) * ${CROATIA_STILL_SCALE})`,
            aspectRatio: CROATIA_ASPECT,
            backgroundImage: `url(${STILL_FOLDER}/croatia.webp)`,
          }}
        />
      )}

      {/* The map's own credits come only with the map, at the same place. */}
      <p className="absolute bottom-2.5 left-2.5 mb-[var(--bottom-nav-total)] rounded-xl bg-white px-2 py-0.5 text-xs text-black/75">
        {MAP_DATA_CREDIT}
      </p>
    </div>
  );
}
