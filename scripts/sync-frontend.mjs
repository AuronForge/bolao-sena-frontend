import { copyFile } from 'node:fs/promises';
await copyFile(new URL('../lib/model.js', import.meta.url), new URL('../public/model.js', import.meta.url));
