import { findNearby } from "@/lib/offline/prices/lookup/find-nearby";
import type {
  INearbyAnswer,
  INearbyQuestion,
} from "@/lib/offline/prices/lookup/nearby-messages";

function answer(message: INearbyAnswer) {
  self.postMessage(message);
}

self.addEventListener(
  "message",
  ({ data }: MessageEvent<INearbyQuestion>) =>
    void findNearby(data.keys).then(
      (products) => answer({ id: data.id, products }),
      (error) => answer({ id: data.id, products: [], failure: String(error) }),
    ),
);
