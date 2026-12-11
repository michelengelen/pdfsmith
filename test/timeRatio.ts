/* eslint-disable no-await-in-loop -- Each run of a time measure waits for the run before it. */
/**
 * A ratio of two times: the best time of the large input over the best time of the small input.
 */

async function batchTime(fn: () => Promise<unknown>, reps: number): Promise<number> {
  const start = performance.now();
  for (let i = 0; i < reps; i += 1) {
    await fn();
  }
  return performance.now() - start;
}

async function bestTime(fn: () => Promise<unknown>, reps: number, runs: number): Promise<number> {
  let result = Infinity;
  for (let i = 0; i < runs; i += 1) {
    result = Math.min(result, await batchTime(fn, reps));
  }
  return result;
}

/**
 * Returns the best time of `large` over the best time of `small`, each of `runs` batches. The best
 * batch of `small` takes 10 ms at least, so a coarse clock gives a usable ratio.
 */
export async function timeRatio(
  small: () => Promise<unknown>,
  large: () => Promise<unknown>,
  runs = 3,
): Promise<number> {
  let reps = 1;
  while ((await batchTime(small, reps)) < 10) {
    reps *= 2;
  }
  const smallTime = await bestTime(small, reps, runs);
  return (await bestTime(large, reps, runs)) / smallTime;
}
