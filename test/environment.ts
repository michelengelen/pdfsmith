/** The test environments of the package. */

const versions = (globalThis as { process?: { versions?: { node?: string } } }).process?.versions;

/** Whether the test runs in Node, without a DOM. */
export const isNodeProject = typeof versions?.node === 'string' && typeof document === 'undefined';

/**
 * Whether the test runs in jsdom. There, the global `Uint8Array` is the one of jsdom, so the
 * checks `instanceof Uint8Array` of `pdfkit` fail for a buffer of Node, and the streams of the
 * file break. The surface and the render run in Node and in the browsers.
 */
export const isJSDOM = typeof navigator !== 'undefined' && navigator.userAgent.includes('jsdom');
