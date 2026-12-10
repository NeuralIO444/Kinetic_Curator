import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// The demo is a standalone page (demo/) importing the library source
// directly, so it always exercises the current code — no build step
// needed before `npm run demo`.
export default defineConfig({
  root: 'demo',
  resolve: {
    alias: {
      'gl-inspector': resolve(__dirname, 'src/index.ts'),
    },
  },
  server: { port: 5180 },
});
