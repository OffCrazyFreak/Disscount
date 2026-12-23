import { CijeneApiError } from "@/lib/cijene-api/errors";

interface IAnswerSlotsOptions {
  count: number;
  waitMs: number;
}

export interface IAnswerSlots {
  run<T>(call: () => Promise<T>): Promise<T>;
}

/** At most `count` calls at once; the next ones wait in arrival order, then fail like a busy price backend. */
export function createAnswerSlots({
  count,
  waitMs,
}: IAnswerSlotsOptions): IAnswerSlots {
  const waiting = new Set<() => void>();
  let free = count;

  function acquire(): Promise<void> {
    if (free > 0) {
      free -= 1;
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(start);
        reject(new CijeneApiError(429, "Too many large price answers", null));
      }, waitMs);

      function start() {
        clearTimeout(timer);
        resolve();
      }

      waiting.add(start);
    });
  }

  // The slot goes straight to the longest waiting call, so a newcomer cannot take it first.
  function release() {
    const [next] = waiting;
    if (!next) {
      free += 1;
      return;
    }

    waiting.delete(next);
    next();
  }

  return {
    async run(call) {
      await acquire();

      try {
        return await call();
      } finally {
        release();
      }
    },
  };
}
