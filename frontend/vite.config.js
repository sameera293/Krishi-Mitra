import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

function versionServiceWorker() {
  return {
    name: 'krishi-service-worker-release-cache',
    apply: 'build',
    async writeBundle() {
      const workerPath = resolve(process.cwd(), 'dist/sw.js');
      const worker = await readFile(workerPath, 'utf8');
      const release = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 17);
      await writeFile(workerPath, worker.replace("const CACHE='krishi-static-v3';", `const CACHE='krishi-static-${release}';`));
    },
  };
}

export default defineConfig({ plugins: [react(), versionServiceWorker()], server: { port: 5173 }, build: { outDir: 'dist' } });
