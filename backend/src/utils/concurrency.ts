/**
 * Limits how many calls run at the same time. The others wait for their turn,
 * first come, first served.
 */
export function createLimiter(
  maxRunning: number,
): <T>(call: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async (call) => {
    if (running >= maxRunning) {
      // the call that ends hands over its place, so running stays the same
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      running++;
    }

    try {
      return await call();
    } finally {
      const next = waiting.shift();
      if (next !== undefined) {
        next();
      } else {
        running--;
      }
    }
  };
}
