import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { currentPool } from '../src/pool-context.js';
import { receiptSnapshot } from '../src/model.js';

const api = 'https://api.example', key = 'bolaosena-2026-draft-v1';
const beforeDeadline = Date.parse('2026-12-20T12:00:00-03:00');
const games = [[1, 2, 3, 4, 5, 6]];
const draft = () => ({ name: 'Pessoa de Teste', phone: '(11) 99999-0000', games, apiOrigin: api });
const savedReceipt = () => ({ id: 'BS26-94E85BB3-08B5-4635-BF91-279A7BA89ABD', name: 'Pessoa de Teste', phone: '+5511999990000', games, totalCents: 600, status: 'pending_payment', saved: true, createdAt: '2026-12-20T15:00:00.000Z', snapshot: receiptSnapshot('Pessoa de Teste', games, '(11) 99999-0000') });

async function fixture({ stored = draft(), now = beforeDeadline, savePdf = () => Promise.resolve(), failApi = false, failPdf = false, customPool = null, failPool = false } = {}) {
  const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'https://frontend.example' + (customPool ? '?bolao=' + customPool.id : ''), runScripts: 'outside-only' });
  const draftKey = customPool && customPool.id !== 'mega-virada-2026' ? 'bolaosena-pool-' + customPool.id + '-v1' : key;
  const { window } = dom, context = dom.getInternalVMContext();
  window.Date.now = () => now;
  Object.defineProperty(window, 'crypto', { value: webcrypto });
  window.AbortSignal = AbortSignal; window.Response = Response;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const opened = [], requests = [], downloads = [];
  window.open = (...args) => opened.push(args);
  window.setInterval = () => 0;
  window.jspdf = { jsPDF: function FakePdfConstructor() {} };
  window.localStorage.setItem(draftKey, JSON.stringify(stored));
  window.fetch = async (url, options) => {
    if (String(url).includes('/api/pools/') && !String(url).endsWith('/participations')) return failPool ? Response.json({ error: 'indisponível' }, { status: 503 }) : Response.json({ pool: customPool ?? currentPool });
    if (String(url).startsWith('/assets/')) return new Response(new Uint8Array([1, 2, 3]));
    requests.push({ url, options });
    return failApi ? Response.json({ error: 'API indisponível.' }, { status: 503 }) : Response.json({ receipt: { ...savedReceipt(), ...(customPool ? { poolId: customPool.id } : {}) } }, { status: 201 });
  };
  const modules = new Map();
  const load = name => {
    if (modules.has(name)) return modules.get(name);
    const pending = (async () => {
    let module;
    if (name === 'config.js') module = new SyntheticModule(['API_BASE_URL'], function () { this.setExport('API_BASE_URL', api); }, { context });
    else if (name === 'receipt.js') module = new SyntheticModule(['createReceiptPdf'], function () {
      this.setExport('createReceiptPdf', () => {
        if (failPdf) throw new Error('Falha ao preparar PDF.');
        return { save: (filename, options) => {
          downloads.push({ filename, options });
          return savePdf({ window, stored: JSON.parse(window.localStorage.getItem(draftKey)) });
        } };
      });
    }, { context });
    else module = new SourceTextModule(await readFile(new URL('../src/' + name, import.meta.url), 'utf8'), { context, identifier: name });
    return module;
    })();
    modules.set(name, pending); return pending;
  };
  const entry = await load('app.js'); await entry.link(specifier => load(specifier.replace('./', ''))); let bootError; try { await entry.evaluate(); } catch (error) { if (!failPool) throw error; bootError = error; }
  const element = id => window.document.getElementById(id);
  const generate = async () => {
    element('download-pdf').click();
    for (let i = 0; i < 100 && element('download-pdf').disabled; i++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(element('download-pdf').disabled, false, 'A geração deve encerrar e liberar a interface.');
  };
  const input = (id, value) => { element(id).value = value; element(id).dispatchEvent(new window.Event('input', { bubbles: true })); };
  return { window, element, bootError, generate, input, requests, downloads, opened, stored: () => JSON.parse(window.localStorage.getItem(draftKey)), close: () => window.close() };
}

test('WhatsApp é liberado antes de abrir PDF e continua disponível após recarregar a página', async () => {
  let persistedAtHandoff;
  const first = await fixture({ savePdf: ({ window, stored }) => {
    assert.equal(window.document.getElementById('send-whatsapp').disabled, false);
    persistedAtHandoff = stored;
    assert.equal(stored.receipt.pdfPrepared, true);
    return Promise.resolve();
  } });
  try {
    assert.equal(first.element('send-whatsapp').disabled, true);
    await first.generate();
    assert.equal(first.requests.length, 1); assert.equal(first.downloads.length, 1);
    assert.equal(first.downloads[0].options.returnPromise, true);
    const reloaded = await fixture({ stored: persistedAtHandoff });
    try {
      assert.equal(reloaded.element('send-whatsapp').disabled, false);
      assert.match(reloaded.element('send-help').textContent, /anexe esse PDF/);
      assert.equal(reloaded.requests.length, 0);
      reloaded.element('send-whatsapp').click();
      assert.equal(reloaded.opened.length, 1);
      assert.match(reloaded.opened[0][0], /^https:\/\/wa\.me\/5511979830357\?text=/);
      assert.ok(decodeURIComponent(reloaded.opened[0][0]).includes(savedReceipt().id));
    } finally { reloaded.close(); }
  } finally { first.close(); }
});

test('autofill com os mesmos dados normalizados preserva a liberação; alteração real invalida', async () => {
  const ui = await fixture();
  try {
    await ui.generate();
    ui.input('participant-name', '  Pessoa   de Teste  ');
    ui.input('participant-phone', '+55 11 99999-0000');
    assert.equal(ui.element('send-whatsapp').disabled, false);
    assert.equal(ui.stored().receipt.pdfPrepared, true);
    ui.input('participant-phone', '(11) 99999-0001');
    assert.equal(ui.element('send-whatsapp').disabled, true);
    assert.equal(ui.stored().receipt, null);
  } finally { ui.close(); }
});

test('falha ao salvar o primeiro PDF não libera WhatsApp e uma nova tentativa reutiliza o comprovante', async () => {
  let attempts = 0;
  const ui = await fixture({ savePdf: () => ++attempts === 1 ? Promise.reject(new Error('Não foi possível abrir o arquivo.')) : Promise.resolve() });
  try {
    await ui.generate();
    assert.equal(ui.element('send-whatsapp').disabled, true);
    assert.equal(ui.stored().receipt.pdfPrepared, false);
    assert.match(ui.element('form-error').textContent, /abrir o arquivo/);
    await ui.generate();
    assert.equal(ui.element('send-whatsapp').disabled, false);
    assert.equal(ui.requests.length, 1);
  } finally { ui.close(); }
});

test('falha da API ou preparação do PDF mantém o botão bloqueado', async () => {
  for (const options of [{ failApi: true }, { failPdf: true }]) {
    const ui = await fixture(options);
    try { await ui.generate(); assert.equal(ui.element('send-whatsapp').disabled, true); assert.equal(ui.downloads.length, 0); }
    finally { ui.close(); }
  }
});

test('outro endereço de API, dados incompatíveis e prazo encerrado mantêm o envio bloqueado', async () => {
  const valid = { ...draft(), receipt: { ...savedReceipt(), pdfPrepared: true } };
  for (const options of [
    { stored: { ...valid, apiOrigin: 'https://outro.example' } },
    { stored: { ...valid, phone: '(11) 99999-0001' } },
    { stored: valid, now: Date.parse('2026-12-28T12:00:00-03:00') },
  ]) {
    const ui = await fixture(options);
    try { assert.equal(ui.element('send-whatsapp').disabled, true); ui.element('send-whatsapp').click(); assert.equal(ui.opened.length, 0); }
    finally { ui.close(); }
  }
});

test('comprovante antigo sem marcador pode gerar o PDF novamente e liberar o envio sem duplicar jogos', async () => {
  const ui = await fixture({ stored: { ...draft(), receipt: savedReceipt() } });
  try {
    assert.equal(ui.element('send-whatsapp').disabled, true);
    await ui.generate();
    assert.equal(ui.element('send-whatsapp').disabled, false);
    assert.equal(ui.requests.length, 0);
    assert.equal(ui.stored().receipt.id, savedReceipt().id);
  } finally { ui.close(); }
});


test('link próprio carrega Pix, WhatsApp e prazo do bolão e grava no endpoint correspondente', async () => {
  const pool = { ...currentPool, id: 'pool-team', name: 'Bolão da equipe', pixKey: 'equipe@example.invalid', beneficiary: 'Organizador da Equipe', whatsapp: '5511988880000', deadline: '2026-12-30T15:30:00.000Z' };
  const ui = await fixture({ customPool: pool });
  try {
    assert.equal(ui.element('page-title').textContent, pool.name); assert.match(ui.window.document.querySelector('.pix-box').textContent, /equipe@example.invalid/);
    assert.match(ui.window.document.querySelector('.rules-list').textContent, /30\/12\/2026 às 12:30/); assert.equal(ui.window.localStorage.getItem(key), null);
    await ui.generate(); assert.match(ui.requests[0].url, /\/api\/pools\/pool-team\/participations$/); assert.equal(ui.stored().receipt.poolId, pool.id);
    ui.element('send-whatsapp').click(); assert.match(ui.opened[0][0], /^https:\/\/wa.me\/5511988880000\?/); assert.ok(decodeURIComponent(ui.opened[0][0]).includes(pool.name));
  } finally { ui.close(); }
});
test('falha ao carregar bolão oculta formulário e não permite usar Pix de outro organizador', async () => {
  const ui = await fixture({ customPool: { ...currentPool, id: 'pool-offline' }, failPool: true });
  try { assert.ok(ui.bootError); assert.equal(ui.window.document.querySelector('main').hidden, true); assert.equal(ui.window.document.querySelector('.contact-link').hidden, true); assert.equal(ui.requests.length, 0); assert.equal(ui.downloads.length, 0); }
  finally { ui.close(); }
});
test('bolão encerrado bloqueia novas dezenas e WhatsApp mesmo antes do prazo configurado', async () => {
  const ui = await fixture({ customPool: { ...currentPool, id: 'pool-closed', status: 'closed' } });
  try { assert.equal(ui.element('number-grid').querySelector('button').disabled, true); assert.equal(ui.element('closed-banner').hidden, false); assert.equal(ui.element('send-whatsapp').disabled, true); }
  finally { ui.close(); }
});
