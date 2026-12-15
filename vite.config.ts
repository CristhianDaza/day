import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'daily-offline-shell',
      apply: 'build',
      enforce: 'post',
      writeBundle(options, bundle) {
        const dir = options.dir!;
        const paths = [
          '/index.html',
          '/manifest.webmanifest',
          '/daily-192.png',
          '/daily-512.png',
          ...Object.keys(bundle)
            .filter((name) => name.startsWith('assets/') && !name.endsWith('.map'))
            .map((name) => '/' + name),
        ];
        const code = readFileSync('src/service-worker.js', 'utf8');
        const hash = createHash('sha256').update(code);
        for (const path of paths) hash.update(path).update(readFileSync(join(dir, path)));
        const version = 'daily-shell-' + hash.digest('hex').slice(0, 16);
        writeFileSync(
          join(dir, 'sw.js'),
          code
            .replace('__DAILY_ASSETS__', JSON.stringify(paths))
            .replace('__DAILY_VERSION__', version)
        );
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firestore', test: /@firebase[\\/]firestore/ },
            { name: 'auth', test: /@firebase[\\/]auth/ },
          ],
        },
      },
    },
  },
});
