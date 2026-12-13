import dotenv from 'dotenv';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from './app.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'replace-with-a-long-random-secret') {
  throw new Error('Set a unique JWT_SECRET in the environment before starting the API');
}

export const app = createApp();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, '0.0.0.0', () => console.log(`Krishi Mitra API listening on ${port}`));
}
