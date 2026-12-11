# Contributing to pdfsmith

## Setup

The package needs Node 22.12 or later and pnpm.

```bash
pnpm install
pnpm exec playwright install chromium firefox webkit
```

The second command is necessary only for the browser tests.

## Commands

| Command               | Use                                                        |
| :-------------------- | :--------------------------------------------------------- |
| `pnpm test`           | Runs the tests in Node                                     |
| `pnpm test:watch`     | Runs the tests in Node again after each change             |
| `pnpm test:chromium`  | Runs the tests in Chromium                                 |
| `pnpm test:firefox`   | Runs the tests in Firefox                                  |
| `pnpm test:webkit`    | Runs the tests in WebKit                                   |
| `pnpm typescript`     | Checks the types                                           |
| `pnpm eslint`         | Checks the code with ESLint                                |
| `pnpm prettier`       | Formats each file                                          |
| `pnpm build`          | Builds `dist`: ES modules, CommonJS, and type declarations |
| `pnpm test:package`   | Checks the built package with `publint` and `attw`         |
| `pnpm check`          | Runs each check that CI runs, except the browser tests     |
| `pnpm validate:pdfua` | Checks the sample files of PDF/UA-1 with veraPDF           |

Run `pnpm check` before you open a pull request.

## The validation of PDF/UA-1

`pnpm validate:pdfua` renders the samples of `scripts/pdfuaSamples.mjs` with the option `conformance`. Then [veraPDF](https://verapdf.org/) checks each file with the profile of PDF/UA-1.

1. Install Java 11 or later.
2. Download `greenfield-apps-1.28.2.jar` from Maven Central: the group is `org.verapdf.apps`, and the artifact is `greenfield-apps`.
3. Build the package: `pnpm build`.
4. Run `VERAPDF_JAR=/path/greenfield-apps-1.28.2.jar pnpm validate:pdfua`.

- The variable `JAVA` names the command of Java. The default is `java`.
- The variable `PDFUA_FONT` names a font file for the text. The default is a font of the system: Arial, DejaVu Sans, or Liberation Sans.
- Run the script after each change of the surface, of the layout elements, or of the option `conformance`.
- Add a sample for each new block kind and each new feature of the file.

## Rules of the code

- Read [`ARCHITECTURE.md`](./ARCHITECTURE.md) before you change a layer.
- Keep the rules of the layers. `src/imports.test.ts` fails for an import that they forbid.
- Do not import a module of Node in `src`. The package also runs in a browser and in a worker.
- Throw a `PDFSmithError`. Its message says what happened, why it is a problem, and how to solve it.
- Add a test for each change of behavior. A test file is next to its source file: `name.test.ts`.
- A test that needs a browser has the name `name.browser.test.ts`.
- Do not add a font file or an image file. The tests make each image by code, and they read the fonts of the system.
- Add a line to [`CHANGELOG.md`](./CHANGELOG.md) for each change that a user of the package sees.

## Text

Write the documentation, the comments, and the commit messages in Simplified Technical English (ASD-STE100):

- Write short sentences in the active voice.
- Give one instruction in each sentence.
- Use the same word for the same thing.

## Releases

### A build on GitHub

The package has no release on npm yet. A project installs a build from the branch `release` of the repository. The branch has only the files of the package, as `pnpm pack` gives them, so the install needs no build.

1. Commit each change on `main`, and run `pnpm check`.
2. Run `pnpm release:branch`. The script builds the package and makes one commit on the branch `release`. It prints the commit.
3. Run `git push origin main release`.
4. In the project, set the dependency to `github:michelengelen/pdfsmith#<commit>`, with the commit of step 2.

### A release on npm

1. Change the version in `package.json`.
2. Move the lines of "Unreleased" in `CHANGELOG.md` below the new version.
3. Run `pnpm publish`. The script `prepublishOnly` runs `pnpm check` first.
