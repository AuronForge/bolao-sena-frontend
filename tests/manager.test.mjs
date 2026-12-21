import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { loginManager, listManagerParticipations, logoutManager } from '../src/manager-api.js';

const api = 'https://api.example', token = 'bs_mgr_' + 'a'.repeat(64);
const profile = { id: 'manager-local', name: 'Gestor de Teste', email: 'gestor@example.invalid', role: 'manager' };
const session = () => ({ accessToken: token, tokenType: 'Bearer', expiresIn: 3600, manager: profile });
const pool = (overrides = {}) => ({ id: 'mega-virada-2026', name: 'Bolão da equipe', deadline: '2026-12-28T15:00:00.000Z', pixKey: 'pix@example.invalid', beneficiary: 'Organizador de Teste', whatsapp: '5511999990000', status: 'open', priceCents: 600, numbersPerGame: 6, shareRule: 'equal_per_person', version: 1, createdAt: '2026-12-21T15:00:00.000Z', updatedAt: '2026-12-21T15:00:00.000Z', ...overrides });
const poolList = (items = [pool()]) => ({ items, pagination: { page: 1, pageSize: 20, totalItems: items.length, totalPages: items.length ? 1 : 0 } });
const record = (index = 1, overrides = {}) => ({ id: 'BS26-LOCAL-' + index, name: 'Participante ' + index, phone: '+5511999990000', games: [[1,2,3,4,5,6]], gameCount: 1, totalCents: 600, status: 'pending_payment', version: 1, createdAt: '2026-12-21T15:00:00.000Z', ...overrides });
function paged(page = 1, pageSize = 10, count = 12) {
  const start = (page - 1) * pageSize;
  return { items: Array.from({ length: Math.max(0, Math.min(pageSize, count - start)) }, (_, i) => record(start + i + 1)), pagination: { page, pageSize, totalItems: count, totalPages: Math.ceil(count / pageSize) } };
}

test('cliente usa JSON no login e Bearer somente nos cabeçalhos, com cache e cookies desativados', async () => {
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, options }); return url.endsWith('/login') ? Response.json(session()) : url.endsWith('/logout') ? new Response(null, { status: 204 }) : Response.json(paged()); };
  assert.equal((await loginManager(api, ' GESTOR@EXAMPLE.INVALID ', 'senha exclusiva de teste', undefined, fetcher)).accessToken, token);
  assert.deepEqual(JSON.parse(calls[0].options.body), { email: 'gestor@example.invalid', password: 'senha exclusiva de teste' });
  assert.equal(calls[0].options.headers.Authorization, undefined);
  await listManagerParticipations(api, token, 1, 10, undefined, fetcher);
  await logoutManager(api, token, fetcher);
  for (const call of calls) { assert.equal(call.options.cache, 'no-store'); assert.equal(call.options.credentials, 'omit'); assert.equal(call.url.includes(token), false); }
  assert.equal(calls[1].options.headers.Authorization, 'Bearer ' + token); assert.equal(calls[2].options.method, 'POST');
});

test('cliente rejeita sessão e listagem inválidas e interpreta o tempo do rate limit', async () => {
  await assert.rejects(loginManager(api, 'a@b.com', 'teste', undefined, async () => Response.json({ ...session(), manager: { ...profile, role: 'participant' } })), /sessão válida/);
  await assert.rejects(listManagerParticipations(api, token, 1, 10, undefined, async () => Response.json({ ...paged(), items: [record()] })), /lista recebida/);
  await assert.rejects(listManagerParticipations(api, token, 1, 10, undefined, async () => Response.json({ ...paged(1,10,1), items: [record(1, { gameCount: 2 })] })), /registro/);
  await assert.rejects(loginManager(api, 'a@b.com', 'teste', undefined, async () => Response.json({ error: 'Muitas tentativas.', retryAfter: 15 }, { status: 429, headers: { 'Retry-After': '15' } })), error => error.status === 429 && error.retryAfter === 15);
  await assert.rejects(logoutManager(api, token, async () => Response.json({})), /não foi confirmado/);
  await assert.rejects(loginManager(api, 'a@b.com', 'teste', undefined, async () => { throw new TypeError('network'); }), /conectar/);
});

async function fixture(handler) {
  const dom = new JSDOM(await readFile(new URL('../src/gestor/index.html', import.meta.url), 'utf8'), { url: 'https://frontend.example/gestor/', runScripts: 'outside-only' });
  const { window } = dom, context = dom.getInternalVMContext(), calls = [];
  let time = Date.parse('2026-12-21T12:00:00-03:00'); const timers = [];
  Object.defineProperty(window, 'crypto', { value: webcrypto }); window.confirm = () => true;
  window.Date.now = () => time; window.AbortSignal = AbortSignal; window.AbortController = AbortController; window.Response = Response;
  window.setTimeout = (callback, ms) => { timers.push({ callback, due: time + ms, cancelled: false }); return timers.length; };
  window.clearTimeout = id => { if (id && timers[id - 1]) timers[id - 1].cancelled = true; };
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  window.fetch = async (url, options) => {
    calls.push({ url, options });
    if (handler) { const value = await handler(url, options, calls); if (value) return value; }
    if (url.endsWith('/api/auth/login')) return Response.json(session());
    if (url.endsWith('/api/auth/logout')) return new Response(null, { status: 204 });
    if (new URL(url).pathname === '/api/admin/pools') return Response.json(poolList());
    const params = new URL(url).searchParams; return Response.json(paged(Number(params.get('page')), Number(params.get('pageSize'))));
  };
  const modules = new Map();
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    const pending = (async () => {
    const module = name === 'config.js' ? new SyntheticModule(['API_BASE_URL'], function () { this.setExport('API_BASE_URL', api); }, { context }) : new SourceTextModule(await readFile(new URL('../src/' + name, import.meta.url), 'utf8'), { context, identifier: name });
    return module;
    })();
    modules.set(name, pending); return pending;
  }
  const entry = await load('manager.js'); await entry.link(path => load(path.replace('./',''))); await entry.evaluate();
  const el = id => window.document.getElementById(id);
  const idle = async predicate => { for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setImmediate(resolve)); } assert.fail('Interface não concluiu a operação.'); };
  const submit = () => { el('manager-email').value = 'gestor@example.invalid'; el('manager-password').value = 'senha exclusiva de teste local'; el('manager-login-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); };
  const home = async () => { submit(); await idle(() => !el('manager-pools').hidden && el('pools-list').children.length > 0 && !el('manager-login-form').hasAttribute('aria-busy')); };
  const login = async () => { await home(); el('pools-list').querySelector('button').click(); await idle(() => !el('manager-dashboard').hidden && !el('manager-login-form').hasAttribute('aria-busy') && !el('manager-records-body').hasAttribute('aria-busy')); };
  return { window, el, calls, submit, home, login, idle, advance: ms => { time += ms; for (const timer of [...timers]) if (!timer.cancelled && timer.due <= time) { timer.cancelled = true; timer.callback(); } }, close: () => dom.window.close() };
}

test('painel exige login, pagina registros e mostra detalhes sem armazenar token ou senha', async () => {
  const ui = await fixture();
  try {
    assert.equal(ui.el('manager-dashboard').hidden, true); assert.equal(ui.calls.length, 0);
    await ui.login();
    assert.equal(ui.el('manager-records-body').children.length, 10); assert.equal(ui.el('stats-records').textContent, '12');
    assert.equal(ui.el('stats-games').textContent, '10'); assert.match(ui.el('stats-amount').textContent, /60,00/);
    assert.equal(ui.el('manager-password').value, ''); assert.equal(ui.window.localStorage.length, 0); assert.equal(ui.window.sessionStorage.length, 0);
    ui.el('manager-records-body').querySelector('button').click();
    assert.equal(ui.el('manager-detail').open, true); assert.equal(ui.el('detail-title').textContent, 'Participante 1'); assert.equal(ui.el('detail-games').children.length, 1);
    assert.deepEqual(Array.from(ui.el('detail-games').querySelectorAll('.detail-balls span'), node => node.textContent), ['01','02','03','04','05','06']);
    ui.el('detail-close').click(); ui.el('manager-next').click();
    await ui.idle(() => ui.el('manager-page-label').textContent === 'Página 2 de 2' && !ui.el('manager-records-body').hasAttribute('aria-busy'));
    assert.equal(ui.el('manager-records-body').children.length, 2); assert.equal(ui.el('manager-next').disabled, true);
    ui.el('manager-page-size').value = '25'; ui.el('manager-page-size').dispatchEvent(new ui.window.Event('change'));
    await ui.idle(() => ui.el('manager-page-label').textContent === 'Página 1 de 1' && !ui.el('manager-records-body').hasAttribute('aria-busy'));
    assert.equal(ui.el('manager-records-body').children.length, 12);
    ui.el('manager-logout').click();
    assert.equal(ui.el('manager-dashboard').hidden, true); assert.equal(ui.el('manager-records-body').children.length, 0); assert.equal(ui.el('detail-title').textContent, '');
    await ui.idle(() => ui.el('login-message').textContent === 'Você saiu da conta.');
    assert.equal(ui.calls.at(-1).options.headers.Authorization, 'Bearer ' + token);
  } finally { ui.close(); }
});

test('credenciais incorretas não exibem dados e rate limit desabilita envio até terminar a espera', async () => {
  let status = 401;
  const ui = await fixture(url => url.endsWith('/login') ? Response.json({ error: 'Muitas tentativas.', retryAfter: 2 }, { status, headers: { 'Retry-After': '2' } }) : undefined);
  try {
    ui.submit(); await ui.idle(() => !ui.el('manager-enter').disabled);
    assert.match(ui.el('login-error').textContent, /E-mail ou senha inválidos/); assert.equal(ui.el('manager-dashboard').hidden, true);
    status = 429; ui.submit(); await ui.idle(() => !ui.el('login-wait').hidden);
    assert.equal(ui.el('manager-enter').disabled, true); assert.match(ui.el('login-wait').textContent, /02 s/);
    const count = ui.calls.length; ui.submit(); assert.equal(ui.calls.length, count);
    ui.advance(2000); assert.equal(ui.el('manager-enter').disabled, false);
  } finally { ui.close(); }
});

test('sessão expirada pela API ou relógio limpa registros e detalhes e solicita novo login', async () => {
  let reject = false;
  const ui = await fixture(url => reject && url.includes('/participations') ? Response.json({ error: 'Sessão expirada.' }, { status: 401 }) : undefined);
  try {
    await ui.login(); ui.el('manager-records-body').querySelector('button').click(); reject = true;
    ui.el('manager-refresh').click(); await ui.idle(() => !ui.el('manager-login').hidden);
    assert.equal(ui.el('manager-detail').open, false); assert.equal(ui.el('manager-records-body').children.length, 0); assert.equal(ui.el('detail-id').textContent, '');
    reject = false; await ui.login(); ui.advance(3600000);
    assert.equal(ui.el('manager-login').hidden, false); assert.equal(ui.el('manager-records-body').children.length, 0);
  } finally { ui.close(); }
});

test('estado vazio é distinto de erro de rede e permite tentar carregar novamente', async () => {
  let mode = 'error';
  const ui = await fixture(url => {
    if (!url.includes('/participations')) return;
    if (mode === 'error') throw new TypeError('network');
    return Response.json(paged(1,10,0));
  });
  try {
    await ui.login(); assert.equal(ui.el('records-error').hidden, false); assert.equal(ui.el('records-empty').hidden, true);
    mode = 'empty'; ui.el('manager-retry').click(); await ui.idle(() => !ui.el('records-empty').hidden);
    assert.equal(ui.el('records-error').hidden, true); assert.equal(ui.el('stats-records').textContent, '0'); assert.equal(ui.el('manager-next').disabled, true);
  } finally { ui.close(); }
});

test('resposta atrasada da listagem não reaparece após logout', async () => {
  let release;
  const ui = await fixture(url => url.includes('/participations') ? new Promise(resolve => { release = () => resolve(Response.json(paged())); }) : undefined);
  try {
    await ui.home(); ui.el('pools-list').querySelector('button').click(); await ui.idle(() => typeof release === 'function');
    ui.el('manager-logout').click(); release(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(ui.el('manager-dashboard').hidden, true); assert.equal(ui.el('manager-records-body').children.length, 0);
  } finally { ui.close(); }
});

test('nomes recebidos são texto e uma página recarregada não recupera a sessão', async () => {
  const ui = await fixture(url => url.includes('/participations') ? Response.json({ ...paged(1,10,1), items: [record(1, { name: '<img src=x onerror=alert(1)>' })] }) : undefined);
  try {
    await ui.login(); assert.equal(ui.el('manager-records-body').querySelector('img'), null); assert.match(ui.el('manager-records-body').textContent, /<img/);
    const fresh = await fixture();
    try { assert.equal(fresh.el('manager-login').hidden, false); assert.equal(fresh.calls.length, 0); }
    finally { fresh.close(); }
  } finally { ui.close(); }
});

test('organizador cria rascunho, abre bolão, recebe link próprio e encerra mantendo a consulta', async () => {
  let created = null;
  const ui = await fixture((url, options) => {
    if (new URL(url).pathname === '/api/admin/pools' && options.method === 'POST') {
      const data = JSON.parse(options.body); assert.equal(data.deadline, '2026-12-29T15:30:00.000Z'); assert.ok(data.creationKey);
      created = pool({ ...data, id: 'pool-new', status: 'draft' }); return Response.json({ pool: created }, { status: 201 });
    }
    if (url.endsWith('/api/admin/pools/pool-new') && options.method === 'PATCH') { const data = JSON.parse(options.body); assert.equal(data.version, created.version); created = { ...created, status: data.status, version: created.version + 1 }; return Response.json({ pool: created }); }
    if (url.includes('/pools/pool-new/participations')) return Response.json(paged(1,10,0));
  });
  try {
    await ui.home(); assert.equal(ui.el('manager-dashboard').hidden, true); ui.el('pool-new').click();
    assert.equal(ui.el('pool-dialog').open, true);
    for (const [id, value] of Object.entries({ 'pool-name': 'Bolão de teste', 'pool-deadline': '2026-12-29T12:30', 'pool-pix': 'pix@example.invalid', 'pool-beneficiary': 'Gestor de Teste', 'pool-whatsapp': '11999990000' })) ui.el(id).value = value;
    ui.el('pool-form').dispatchEvent(new ui.window.Event('submit', { bubbles: true, cancelable: true }));
    await ui.idle(() => !ui.el('manager-dashboard').hidden && !ui.el('pool-dialog').open && !ui.el('records-empty').hidden);
    assert.equal(ui.el('pool-open').hidden, false); assert.equal(ui.el('pool-copy').hidden, true);
    ui.el('pool-open').click(); await ui.idle(() => ui.el('pool-open').hidden);
    assert.equal(ui.el('pool-edit').hidden, true); assert.equal(ui.el('pool-copy').hidden, false); assert.match(ui.el('pool-summary').querySelector('a').href, /\?bolao=pool-new$/);
    await ui.idle(() => ui.el('records-loading').hidden);
    ui.el('pool-close').click(); await ui.idle(() => ui.el('pool-close').hidden);
    assert.match(ui.el('pool-summary').textContent, /Encerrado/); assert.equal(ui.el('manager-dashboard').hidden, false);
    ui.el('pools-back').click(); await ui.idle(() => !ui.el('manager-pools').hidden && ui.el('pools-list').children.length > 0); assert.equal(ui.el('manager-records-body').children.length, 0);
  } finally { ui.close(); }
});

test('conferência exige ciência e observação; confirmação, histórico e cancelamento são enviados ao bolão selecionado', async () => {
  let item = record(1), history = [];
  const ui = await fixture((url, options) => {
    if (url.endsWith('/history')) return Response.json({ items: history });
    if (options.method === 'PATCH' && url.includes('/participations/')) {
      const data = JSON.parse(options.body); assert.equal(data.version, item.version); assert.match(url, /\/pools\/mega-virada-2026\/participations\//);
      history.push({ id: 'audit-' + item.version, managerName: 'Gestor de Teste', createdAt: item.createdAt, fromStatus: item.status, toStatus: data.status, reason: data.reason });
      item = { ...item, status: data.status, version: item.version + 1 }; return Response.json({ participation: { id: item.id, status: item.status, version: item.version } });
    }
    if (url.includes('/participations')) return Response.json({ ...paged(1,10,1), items: [item] });
  });
  try {
    await ui.login(); ui.el('manager-records-body').querySelector('button').click();
    ui.el('detail-confirm').click(); assert.match(ui.el('detail-action-message').textContent, /observação/);
    ui.el('detail-reason').value = 'Pix recebido e jogos conferidos'; ui.el('detail-confirm').click(); assert.match(ui.el('detail-action-message').textContent, /seu banco/);
    assert.equal(ui.calls.some(call => call.options.method === 'PATCH'), false);
    ui.el('detail-ack').checked = true; ui.el('detail-confirm').click(); await ui.idle(() => !ui.el('manager-detail').open && ui.el('manager-records-body').textContent.includes('Confirmada'));
    ui.el('manager-records-body').querySelector('button').click(); assert.equal(ui.el('detail-confirm').hidden, true); ui.el('detail-history-load').click(); await ui.idle(() => ui.el('detail-history-list').children.length === 1);
    assert.match(ui.el('detail-history-list').textContent, /Pix recebido/);
    ui.el('detail-reason').value = 'Cancelamento solicitado pela pessoa'; ui.el('detail-cancel').click(); await ui.idle(() => !ui.el('manager-detail').open && ui.el('manager-records-body').textContent.includes('Cancelada'));
    ui.el('manager-records-body').querySelector('button').click(); assert.equal(ui.el('detail-management').hidden, true); assert.equal(history.length, 2);
  } finally { ui.close(); }
});

test('conflito de versão mantém detalhes, informa o erro e não afirma confirmação', async () => {
  const ui = await fixture((url, options) => options.method === 'PATCH' ? Response.json({ error: 'O comprovante mudou. Atualize a lista.' }, { status: 409 }) : undefined);
  try {
    await ui.login(); ui.el('manager-records-body').querySelector('button').click(); ui.el('detail-reason').value = 'Pix conferido'; ui.el('detail-ack').checked = true; ui.el('detail-confirm').click();
    await ui.idle(() => ui.el('detail-action-message').textContent.includes('mudou')); assert.equal(ui.el('manager-detail').open, true); assert.equal(ui.el('detail-status').textContent, 'Aguardando conferência'); assert.equal(ui.el('detail-confirm').disabled, false);
  } finally { ui.close(); }
});
