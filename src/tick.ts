/**
 * The pauses of the export: after each 16 ms of work, the export gives the control back to the
 * event loop, so a `signal` can stop it and the page stays usable. A pause uses the fastest way of
 * the environment that lets the timers run: `setImmediate`, then a `MessageChannel`, then
 * `setTimeout`. `scheduler.yield()` is not one: its continuation runs before the timers, so a
 * timer could not stop the export. The ticker keeps no port and no timer after `close()`.
 */

/** The work between two pauses, in milliseconds. */
export const SLICE = 16;

export interface Ticker {
  /** Whether the work since the last pause is longer than one slice. */
  readonly due: () => boolean;
  /** Resolves on a later task of the event loop. */
  readonly pause: () => Promise<void>;
  /** Closes the port of the ticker, when it has one. */
  readonly close: () => void;
}

/** The clock of the ticker: a test can give its own. */
export type Clock = () => number;

const now: Clock = () => performance.now();

export function createTicker(clock: Clock = now): Ticker {
  let last = clock();
  const due = () => clock() - last >= SLICE;
  const { setImmediate } = globalThis as {
    setImmediate?: ((callback: () => void) => unknown) | undefined;
  };
  let next: () => Promise<void>;
  let close = () => {};
  if (typeof setImmediate === 'function') {
    next = () =>
      new Promise((resolve) => {
        setImmediate(resolve);
      });
  } else if (typeof MessageChannel === 'function') {
    const channel = new MessageChannel();
    const waiting: (() => void)[] = [];
    channel.port1.onmessage = () => waiting.shift()?.();
    next = () =>
      new Promise((resolve) => {
        waiting.push(resolve);
        channel.port2.postMessage(null);
      });
    close = () => {
      channel.port1.close();
      channel.port2.close();
    };
  } else {
    next = () =>
      new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
  }
  const pause = async () => {
    await next();
    last = clock();
  };
  return { due, pause, close };
}
