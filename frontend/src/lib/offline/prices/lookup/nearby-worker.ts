import { findNearby } from "@/lib/offline/prices/lookup/find-nearby";
import type {
  INearbyAnswer,
  INearbyQuestion,
} from "@/lib/offline/prices/lookup/nearby-messages";
import { searchNearby } from "@/lib/offline/prices/lookup/search-nearby";

function answer(message: INearbyAnswer) {
  self.postMessage(message);
}

self.addEventListener(
  "message",
  ({ data }: MessageEvent<INearbyQuestion>) =>
    void (
      "keys" in data
        ? findNearby(data.keys)
        : searchNearby(data.words, data.filter)
    ).then(
      (products) => answer({ id: data.id, products }),
      (error) => answer({ id: data.id, products: [], failure: String(error) }),
    ),
);
