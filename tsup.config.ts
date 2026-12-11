import { defineConfig } from 'tsup';

// One file for each entry and each module format. The libraries stay imports, so an application
// has one copy of each.
export default defineConfig({
  entry: { index: 'src/index.ts', html: 'src/html/index.ts', testing: 'src/testing/index.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
});
