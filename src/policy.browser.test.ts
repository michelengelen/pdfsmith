/**
 * The package in a browser under a strict Content Security Policy.
 * esbuild bundles an entry for a browser, without a polyfill, and a frame runs the bundle with a
 * policy that has no `unsafe-eval`, no `wasm-unsafe-eval`, no `unsafe-inline`, and no worker.
 */
import { describe, expect, it } from 'vitest';

import { readPDF } from './testing/index';

declare module 'vitest/browser' {
  interface BrowserCommands {
    bundlePolicy: (moduleUrl: string) => Promise<string>;
  }
}

/** The policy of the frame: only the bundle runs, from a `blob:` URL. */
const POLICY =
  "default-src 'none'; script-src blob:; worker-src 'none'; connect-src 'none'; img-src 'none'";

describe('the browser bundle under a strict Content Security Policy', () => {
  it('writes a tagged file without a violation report', async () => {
    const { commands } = await import('vitest/browser');
    // A served bundle has the URL of its file. The `blob:` URL of the test cannot be a base.
    const code = await commands.bundlePolicy(
      new URL('/assets/bundle.js', window.location.href).href,
    );
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const host = document.createElement('iframe');
    const violations: string[] = [];
    const result = new Promise<{ kind: string; bytes?: Uint8Array; message?: string }>(
      (resolve) => {
        window.addEventListener('message', function listener(event: MessageEvent) {
          if (event.source === host.contentWindow) {
            window.removeEventListener('message', listener);
            resolve(event.data);
          }
        });
      },
    );
    host.srcdoc =
      '<!doctype html><html><head><meta charset="utf-8">' +
      `<meta http-equiv="Content-Security-Policy" content="${POLICY}">` +
      '</head><body></body></html>';
    const loaded = new Promise((resolve) => {
      host.addEventListener('load', resolve, { once: true });
    });
    document.body.append(host);
    await loaded;
    const page = host.contentDocument!;
    page.addEventListener('securitypolicyviolation', (event) => {
      violations.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
    const failed = new Promise<{ kind: string; bytes?: Uint8Array; message?: string }>(
      (resolve) => {
        host.contentWindow!.addEventListener('error', (event) => {
          resolve({ kind: 'error', message: String(event.message) });
        });
      },
    );
    // The policy is active: an inline script does not run.
    const inline = page.createElement('script');
    inline.textContent = 'window.inlineRan = true;';
    page.head.append(inline);
    const script = page.createElement('script');
    script.src = url;
    page.head.append(script);
    try {
      const data = await Promise.race([result, failed]);
      expect(data.message).toBe(undefined);
      expect(data.kind).toBe('pdf');
      const file = await readPDF(data.bytes!);
      expect(file.marked).toBe(true);
      expect(file.title).toBe('Policy');
      expect(file.pages[0].texts.map((item) => item.text)).toEqual([
        'Title',
        'Text with ',
        'a link',
        '1',
      ]);
      expect(file.pages[0].links.map((link) => link.uri)).toEqual(['https://example.com/']);
      expect((host.contentWindow as unknown as { inlineRan?: boolean }).inlineRan).toBe(undefined);
      // The report of the inline script is the only one.
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      expect(violations.filter((item) => !item.endsWith(' inline'))).toEqual([]);
    } finally {
      host.remove();
      URL.revokeObjectURL(url);
    }
  });
});
