import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // Keep CSS unminified in the experiment build. This avoids a native-only
    // minifier in signed desktop runtimes and preserves readable diagnostics.
    cssMinify: false,
  },
});
