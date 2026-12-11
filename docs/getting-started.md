# Get started

This page shows how to install `pdfsmith` and make a first PDF file in Node, in a browser, and on a server.

Guides: [Get started](./getting-started.md) | [Input](./input.md) | [HTML](./html.md) | [Options](./options.md) | [Accessibility](./accessibility.md) | [Testing](./testing.md) | [README](../README.md)

## Install the package

The package has no release on npm. Install it from the branch `release` of its GitHub repository.

```bash
npm install github:michelengelen/pdfsmith#release
```

Use one of these commands for another package manager:

```bash
pnpm add github:michelengelen/pdfsmith#release
yarn add pdfsmith@github:michelengelen/pdfsmith#release
bun add github:michelengelen/pdfsmith#release
```

Yarn 4 can block a Git repository. If its message names the setting `approvedGitRepositories`, add the repository to the file `.yarnrc.yml`:

```yaml
approvedGitRepositories:
  - 'https://github.com/michelengelen/pdfsmith.git'
```

- The package needs Node 22.12 or later.
- The package has an ESM build and a CommonJS build. Each build has its types for TypeScript.
- The package has three entries: `pdfsmith` for the render, `pdfsmith/html` for HTML, and `pdfsmith/testing` for tests.
- The package is in an early alpha stage. Its API can change.

## Make a first file in Node

`renderPDFBytes` gives the bytes of a PDF file. Write the bytes to a file with `node:fs`.

1. Save this code as `report.mjs`:

   ```js
   import { writeFile } from 'node:fs/promises';
   import { renderPDFBytes } from 'pdfsmith';

   const bytes = await renderPDFBytes({
     title: 'Report',
     lang: 'en',
     blocks: [
       { kind: 'heading', content: 'Report' },
       'The text of the report.',
       { kind: 'list', items: ['The first item', 'The second item'] },
       {
         kind: 'table',
         headerRows: 1,
         rows: [
           ['Region', 'Orders'],
           ['North', '1,697'],
           ['South', '5,052'],
         ],
       },
     ],
   });

   await writeFile('report.pdf', bytes);
   ```

2. Run the script:

   ```bash
   node report.mjs
   ```

3. Open the file `report.pdf`.

- The bytes are a `Uint8Array`.
- The input is plain data. A text in the list `blocks` is a paragraph, and each other block is an object with a `kind`.
- The fields `title` and `lang` give the title and the language of the file.
- Without a font file, the file uses the standard fonts of PDF. They have only the characters of Western European languages.
- [Input](./input.md) has each block and each field. [Options](./options.md) has the page size, the fonts, and the other options.

A CommonJS module loads the package with `require`:

```js
const { writeFile } = require('node:fs/promises');
const { renderPDFBytes } = require('pdfsmith');

renderPDFBytes({ title: 'Report', blocks: ['The text of the report.'] }).then((bytes) =>
  writeFile('report.pdf', bytes),
);
```

## Make a first file in a browser

`renderPDF` gives a `Blob` with the media type of a PDF file. Give the `Blob` an address with `URL.createObjectURL`, and put the address in a download link.

1. Add a button and a hidden link to the page:

   ```html
   <button id="make" type="button">Make the report</button>
   <a id="download" download="report.pdf" hidden>Download the report</a>
   ```

2. Add this code to the script of the page:

   ```ts
   import { renderPDF } from 'pdfsmith';

   const button = document.querySelector<HTMLButtonElement>('#make')!;
   const link = document.querySelector<HTMLAnchorElement>('#download')!;

   button.addEventListener('click', async () => {
     const file = await renderPDF({
       title: 'Report',
       lang: 'en',
       blocks: [{ kind: 'heading', content: 'Report' }, 'The text of the report.'],
     });
     link.href = URL.createObjectURL(file);
     link.hidden = false;
   });
   ```

3. Build the page with a bundler, for example Vite.
4. Click the button, and then click the link. The browser saves the file `report.pdf`.

- The package imports its dependencies by their names, so a browser needs the bundle of a bundler.
- Call `URL.revokeObjectURL(link.href)` when the page does not need the link.
- The render gives the control back to the event loop after each 16 ms of work. So the page stays usable.
- In a browser, the render loads each image with `fetch`. See [Load the images](./options.md#load-the-images-resolveimage-and-onimageerror).
- The render does not run in jsdom. It throws a `PDFSmithError` there.

## Render in a Web Worker

A worker keeps the work of the render away from the main thread of the page. The page sends the input to the worker, and the worker sends the file back.

1. Save this code as `pdf.worker.ts`:

   ```ts
   import { renderPDF } from 'pdfsmith';
   import type { PDFRenderInput } from 'pdfsmith';

   self.onmessage = async (event: MessageEvent<PDFRenderInput>) => {
     try {
       const file = await renderPDF(event.data, {
         footer: ({ pageNumber, pageCount }) => `${pageNumber} / ${pageCount}`,
       });
       self.postMessage({ file });
     } catch (error) {
       self.postMessage({ error: String(error) });
     }
   };
   ```

2. Start the worker from the script of the page. The page has the link of the sample before this one.

   ```ts
   import type { PDFRenderInput } from 'pdfsmith';

   const link = document.querySelector<HTMLAnchorElement>('#download')!;
   const worker = new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' });

   worker.onmessage = (event: MessageEvent<{ file?: Blob; error?: string }>) => {
     const { file, error } = event.data;
     if (file === undefined) {
       console.error(error);
       return;
     }
     link.href = URL.createObjectURL(file);
     link.hidden = false;
   };

   const input: PDFRenderInput = {
     title: 'Report',
     lang: 'en',
     blocks: [{ kind: 'heading', content: 'Report' }, 'The text of the report.'],
   };
   worker.postMessage(input);
   ```

- The input is plain data, so `postMessage` can send it. A `Blob` can also go through `postMessage`.
- An option that is a function cannot go through `postMessage`. Set `header`, `footer`, `resolveImage`, and `onReport` in the worker.
- A worker has no DOM. The render needs none.
- In a worker, the default of `resolveImage` is `fetch`, as in a page.
- To stop the render, call `worker.terminate()`.
- Vite reads the line with `new URL` and builds the worker. For another bundler, see its documentation.

## Render on a server from the input of a client

The input is JSON, so a client can send it to a server. A small input can ask for a large file, so set limits on the server.

1. Save this code as `server.mjs`:

   ```js
   import { createServer } from 'node:http';
   import { PDFSmithError, checkRenderInput, checkRenderOptions, renderPDFBytes } from 'pdfsmith';

   const MAX_BODY_BYTES = 1_000_000;
   const options = { pageSize: 'a4', maxPages: 50 };

   // A wrong option stops the server at its start.
   checkRenderOptions(options);

   async function readJSON(request) {
     const chunks = [];
     let size = 0;
     for await (const chunk of request) {
       size += chunk.length;
       if (size > MAX_BODY_BYTES) {
         throw new Error('The body of the request is too large.');
       }
       chunks.push(chunk);
     }
     return JSON.parse(Buffer.concat(chunks).toString('utf8'));
   }

   function send(response, status, text) {
     response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
     response.end(text);
   }

   const server = createServer(async (request, response) => {
     let input;
     try {
       input = await readJSON(request);
       // A wrong value gives a `PDFSmithError` with the path of the value.
       checkRenderInput(input);
     } catch (error) {
       const text =
         error instanceof PDFSmithError ? error.message : 'Send JSON of 1 MB at most in the body.';
       send(response, 400, text);
       return;
     }
     try {
       const bytes = await renderPDFBytes(input, {
         ...options,
         signal: AbortSignal.timeout(10_000),
       });
       response.writeHead(200, { 'Content-Type': 'application/pdf' });
       response.end(bytes);
     } catch (error) {
       if (error instanceof PDFSmithError) {
         // With these options, the cause is a file of more than `maxPages` pages.
         send(response, 413, error.message);
       } else if (error instanceof Error && error.name === 'TimeoutError') {
         send(response, 503, 'The render took more than 10 seconds.');
       } else {
         send(response, 500, 'The render failed.');
       }
     }
   });

   server.listen(3000);
   ```

2. Start the server:

   ```bash
   node server.mjs
   ```

3. Send an input to the server:

   ```bash
   curl http://localhost:3000 --data '{"title":"Report","blocks":["The text of the report."]}' --output report.pdf
   ```

The sample has these limits:

| Limit                                 | Effect                                                                                |
| :------------------------------------ | :------------------------------------------------------------------------------------ |
| `MAX_BODY_BYTES`                      | The server reads 1 MB of JSON at most.                                                |
| `checkRenderInput(input)`             | A wrong value gives a `PDFSmithError`. The message has the path of the value.         |
| `maxPages: 50`                        | The render stops with a `PDFSmithError` when the file needs more than 50 pages.       |
| `signal: AbortSignal.timeout(10_000)` | The render stops after 10 seconds. The promise rejects with the reason of the signal. |

- `checkRenderInput` does the checks of the render without a render. `renderPDFBytes` does the same checks again.
- A `PDFSmithError` has no code. The sample checks the input first, so an error of the render has another cause.
- The reason of `AbortSignal.timeout` is an error with the name `TimeoutError`. It is not a `PDFSmithError`.
- Outside a browser, the default of `resolveImage` reads only `data:` URLs. So the input of a client cannot make the server send a request.
- To load images on a server, pass a function that accepts only your folders or your hosts. See [Load the images](./options.md#load-the-images-resolveimage-and-onimageerror).

## Next steps

- [Input](./input.md): the blocks, the text, the tables, the images, and the footnotes.
- [HTML](./html.md): a file from HTML or from Markdown.
- [Options](./options.md): the page, the fonts, the images, the header, the footer, the limits, and the report.
- [Accessibility](./accessibility.md): the tags of the file, and PDF/UA-1.
- [Testing](./testing.md): a reader of the files for the tests of your application.
- [README](../README.md): the overview of the package.
