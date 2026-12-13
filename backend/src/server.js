import dotenv from 'dotenv';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { validateJwtSecret } from './config/security.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
validateJwtSecret(process.env.JWT_SECRET, process.env.NODE_ENV);

export const app = createApp();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, '0.0.0.0', () => console.log(`Krishi Mitra API listening on ${port}`));
}
