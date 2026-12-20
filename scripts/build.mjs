import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function validateApiBaseUrl(value, production = false) {
  if (!String(value ?? '').trim()) throw new Error('Configure API_BASE_URL com o endereço da API Cloudflare Workers antes do build.');
  let url;
  try { url = new URL(String(value).trim()); } catch { throw new Error('API_BASE_URL deve ser uma URL válida.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('API_BASE_URL deve conter apenas a origem da API, sem credenciais, caminhos ou parâmetros.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local && !production)) throw new Error('API_BASE_URL deve usar HTTPS. HTTP é permitido apenas para desenvolvimento local.');
  return url.origin;
}

export async function build(root, value, production = false) {
  const apiBaseUrl = validateApiBaseUrl(value, production);
  const output = resolve(root, 'dist');
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  await cp(resolve(root, 'public'), output, { recursive: true });
  await cp(resolve(root, 'src'), output, { recursive: true });
  await writeFile(resolve(output, 'config.js'), `export const API_BASE_URL = ${JSON.stringify(apiBaseUrl)};\n`);
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = await build(fileURLToPath(new URL('../', import.meta.url)), process.env.API_BASE_URL, process.env.VERCEL === '1');
  console.log(`Frontend gerado em ${output}.`);
}
