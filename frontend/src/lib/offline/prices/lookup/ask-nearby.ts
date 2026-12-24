import { readHeld } from "@/lib/offline/prices/files/price-files-store";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import type {
  INearbyAnswer,
  INearbyQuestion,
} from "@/lib/offline/prices/lookup/nearby-messages";

// A list asks for each product on its own; together they need one pass over the files.
const GATHER_MS = 20;

// The open files take tens of MB of memory.
const CLOSE_AFTER_MS = 60_000;

const GIVE_UP_AFTER_MS = 15_000;

let worker: Worker | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;
let lastId = 0;
let openQuestions = 0;
let gathered: Promise<INearbyProduct[]> | null = null;
let gatheredKeys = new Set<string>();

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
function askWorker(keys: string[]): Promise<INearbyProduct[]> {
  const asked = openWorker();
  const question: INearbyQuestion = { id: ++lastId, keys };

  openQuestions += 1;

  return new Promise((resolve) => {
    const giveUp = setTimeout(onFailure, GIVE_UP_AFTER_MS);

    function finish(products: INearbyProduct[]) {
      clearTimeout(giveUp);
      asked.removeEventListener("message", onAnswer);
      asked.removeEventListener("error", onFailure);
      openQuestions -= 1;
      if (openQuestions === 0)
        closing = setTimeout(closeWorker, CLOSE_AFTER_MS);
      resolve(products);
    }

    function onAnswer({ data }: MessageEvent<INearbyAnswer>) {
      if (data.id === question.id) finish(data.products);
    }

    // A worker that failed to load never answers, so the next question gets a new one.
    function onFailure() {
      if (worker === asked) closeWorker();
      finish([]);
    }

    asked.addEventListener("message", onAnswer);
    asked.addEventListener("error", onFailure);
    asked.postMessage(question);
  });
}

async function askTogether(): Promise<INearbyProduct[]> {
  await new Promise((resolve) => setTimeout(resolve, GATHER_MS));

  const keys = [...gatheredKeys];
  gathered = null;
  gatheredKeys = new Set();

  // Without files there is no point in starting the worker.
  return (await readHeld()) ? askWorker(keys) : [];
}

/** What the files on this phone say about the products, none for a product no nearby store sells. */
export async function askNearby(keys: string[]): Promise<INearbyProduct[]> {
  for (const key of keys) gatheredKeys.add(key);
  gathered ??= askTogether();

  const products = await gathered.catch(() => []);

  return products.filter(
    ({ askedKey, prices }) => keys.includes(askedKey) && prices.length > 0,
  );
}
