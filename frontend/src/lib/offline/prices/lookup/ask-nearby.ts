import { readHeld } from "@/lib/offline/prices/files/price-files-store";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import type {
  INearbyAnswer,
  INearbyQuestion,
  NearbyRequest,
} from "@/lib/offline/prices/lookup/nearby-messages";
import type { ISearchFilter } from "@/lib/offline/prices/lookup/search-nearby";
import reportLookupFailure from "@/lib/offline/prices/lookup/report-lookup-failure";

// The open files take tens of MB of memory.
const CLOSE_AFTER_MS = 60_000;

const GIVE_UP_AFTER_MS = 15_000;

let worker: Worker | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;
let lastId = 0;
let openQuestions = 0;

function closeWorker() {
  worker?.terminate();
  worker = null;
}

function openWorker(): Worker {
  clearTimeout(closing);
  worker ??= new Worker(new URL("./nearby-worker.ts", import.meta.url), {
    type: "module",
  });

  return worker;
}

// Off the main thread, because reading the files would freeze the screen for a moment on a slow phone.
function askWorker(request: NearbyRequest): Promise<INearbyProduct[] | null> {
  const asked = openWorker();
  const question: INearbyQuestion = { ...request, id: ++lastId };

  openQuestions += 1;

  return new Promise((resolve) => {
    const giveUp = setTimeout(onFailure, GIVE_UP_AFTER_MS);

    function finish(products: INearbyProduct[] | null) {
      clearTimeout(giveUp);
      asked.removeEventListener("message", onAnswer);
      asked.removeEventListener("error", onFailure);
      openQuestions -= 1;
      if (openQuestions === 0)
        closing = setTimeout(closeWorker, CLOSE_AFTER_MS);
      resolve(products);
    }

    function onAnswer({ data }: MessageEvent<INearbyAnswer>) {
      if (data.id !== question.id) return;

      if (data.failure) reportLookupFailure(data.failure);
      finish(data.failure ? null : data.products);
    }

    // A worker that failed to load never answers, so the next question gets a new one.
    function onFailure() {
      if (worker === asked) closeWorker();
      reportLookupFailure("the worker did not answer");
      finish(null);
    }

    asked.addEventListener("message", onAnswer);
    asked.addEventListener("error", onFailure);
    asked.postMessage(question);
  });
}

// Null when the lookup failed, which is reported and never the same as finding nothing.
async function askHeld(
  request: NearbyRequest,
): Promise<INearbyProduct[] | null> {
  try {
    // Without files there is no point in starting the worker.
    if (!(await readHeld())) return [];

    const products = await askWorker(request);

    return products && products.filter(({ prices }) => prices.length > 0);
  } catch (error) {
    reportLookupFailure(String(error));

    return null;
  }
}

async function lookup(request: NearbyRequest) {
  const found = await askHeld(request);
  if (!found) throw new Error("the search on this phone failed");

  return found;
}

/** What the files on this phone say about the products, none for a product no kept store sells. */
export async function askNearby(keys: string[]) {
  return lookup({ keys });
}

/** Rejects when the lookup failed, so a failure is never kept or shown as "nothing found". */
export async function askNearbySearch(words: string[], filter: ISearchFilter) {
  return lookup({ words, filter });
}
