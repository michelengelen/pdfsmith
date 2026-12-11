import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { bundlePolicy, bundleWorker } from './test/bundle.mts';

// `VITEST_BROWSER=chromium`, `firefox`, or `webkit` runs the tests in that browser. Without it,
// the tests run in Node, without a DOM.
const browser = process.env.VITEST_BROWSER;

/** The standard fonts of `pdfkit` that the surface registers. */
const STANDARD_FONTS = [
  'Courier',
  'CourierBold',
  'CourierBoldOblique',
  'CourierOblique',
  'Helvetica',
  'HelveticaBold',
  'HelveticaBoldOblique',
  'HelveticaOblique',
].map((name) => `pdfkit/standard-fonts/${name}`);

export default defineConfig({
  // A bare import outside the list reloads the browser run.
  optimizeDeps: {
    include: ['pdfkit', 'fontkit', 'linebreak', 'bidi-js', ...STANDARD_FONTS],
  },
  test: {
    include: ['src/**/*.test.ts'],
    testTimeout: 30000,
    ...(browser === undefined
      ? {
          environment: 'node',
          // A browser test file runs only in a browser.
          exclude: ['src/**/*.browser.test.ts'],
        }
      : {
          // A Node test file runs only in Node. Its imports must not reach the browser: Vite
          // optimizes a new dependency in the middle of a run, and Firefox then stops.
          exclude: ['src/**/*.node.test.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            screenshotFailures: false,
            instances: [{ browser: browser as 'chromium' | 'firefox' | 'webkit' }],
            commands: { bundlePolicy, bundleWorker },
          },
        }),
  },
});
