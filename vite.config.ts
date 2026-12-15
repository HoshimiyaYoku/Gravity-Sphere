import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const notices = {
  'LICENSE': 'LICENSE.txt',
  'LICENSES/CC-BY-SA-4.0.txt': 'LICENSES/CC-BY-SA-4.0.txt',
  'node_modules/three/LICENSE': 'third-party-licenses/three-MIT.txt',
  'node_modules/@dimforge/rapier3d-compat/LICENSE': 'third-party-licenses/rapier-Apache-2.0.txt',
  'node_modules/vite/LICENSE.md': 'third-party-licenses/vite-MIT.txt',
};

function sourceRevision() {
  try {
    return execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    // A checkout from a source archive may have neither Git nor a .git directory.
    return 'main';
  }
}

export default defineConfig({
  plugins: [{
    name: 'gravity-source-and-licenses',
    apply: 'build',
    transformIndexHtml(html) {
      for (const [source, file] of Object.entries(notices)) {
        html = html.replace(`href="./${source}"`, `href="./${file}"`);
      }
      return html.replace('/tree/main"', `/tree/${sourceRevision()}"`);
    },
    generateBundle() {
      for (const [source, fileName] of Object.entries(notices)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(source) });
      }
    },
  }],
  build: {
    // Keep CSS unminified in the experiment build. This avoids a native-only
    // minifier in signed desktop runtimes and preserves readable diagnostics.
    cssMinify: false,
  },
});
