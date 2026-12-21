import { API_BASE_URL } from './config.js';
import { loginManager, listManagerParticipations, logoutManager } from './manager-api.js';
import { formatMoney, formatNumber, formatPhone } from './model.js';

const $ = id => document.getElementById(id);
let token = null, expiresAt = 0, sessionTimer, retryTimer, retryUntil = 0;
let epoch = 0, activeRequest, loginBusy = false, listBusy = false;
let page = 1, pageSize = 10, totalPages = 0, records = [];
const date = value => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const statusLabel = value => { const labels = { pending_payment: 'Aguardando conferência', confirmed: 'Confirmada', cancelled: 'Cancelada' }; return Object.hasOwn(labels, value) ? labels[value] : 'Status: ' + value; };
function message(id, value) { $(id).textContent = value; $(id).hidden = !value; }
function resetDetail() { if ($('manager-detail').open) $('manager-detail').close(); $('detail-games').replaceChildren(); for (const id of ['detail-title', 'detail-id', 'detail-phone', 'detail-date', 'detail-amount', 'detail-status']) $(id).textContent = ''; }
function clearRecords() {
  records = []; totalPages = 0; resetDetail(); $('manager-records-body').replaceChildren();
  $('manager-records-body').removeAttribute('aria-busy');
  for (const id of ['stats-records', 'stats-games', 'stats-amount']) $(id).textContent = '—';
  for (const id of ['records-table-wrap', 'records-empty', 'records-error', 'records-loading']) $(id).hidden = true;
  $('records-status').textContent = ''; $('manager-page-label').textContent = 'Sem páginas';
  $('manager-prev').disabled = true; $('manager-next').disabled = true;
}
function showLogin(notice = '') {
  epoch++; activeRequest?.abort(); activeRequest = null; token = null; expiresAt = 0; clearTimeout(sessionTimer);
  loginBusy = false; listBusy = false; clearRecords();
  $('manager-name').textContent = ''; $('manager-session-time').textContent = '';
  $('manager-dashboard').hidden = true; $('manager-login').hidden = false; $('manager-logout').hidden = true;
  $('manager-password').value = ''; $('manager-password').type = 'password'; $('toggle-password').textContent = 'Mostrar'; $('toggle-password').setAttribute('aria-pressed', 'false'); $('toggle-password').setAttribute('aria-label', 'Mostrar senha');
  $('manager-email').disabled = false; $('manager-password').disabled = false;
  $('manager-login-form').removeAttribute('aria-busy'); message('login-error', ''); message('login-message', notice);
  updateRetry(); $('login-title').focus();
}
function updateRetry() {
  const seconds = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000));
  $('manager-enter').disabled = loginBusy || seconds > 0;
  $('manager-enter').textContent = loginBusy ? 'Entrando…' : 'Entrar';
  message('login-wait', seconds ? `Aguarde ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s para tentar novamente.` : '');
  clearTimeout(retryTimer);
  if (seconds) retryTimer = setTimeout(updateRetry, 1000);
}
function sessionActive() {
  if (!token) return false;
  if (Date.now() >= expiresAt) { showLogin('Sua sessão expirou. Entre novamente para continuar.'); return false; }
  return true;
}
function appendText(parent, tag, className, value) { const el = document.createElement(tag); el.className = className; el.textContent = value; parent.append(el); return el; }
function cell(row, label) { const el = document.createElement('td'); el.setAttribute('role', 'cell'); if (label) appendText(el, 'span', 'mobile-label', label); row.append(el); return el; }
function showDetail(item) {
  if (!sessionActive()) return;
  $('detail-title').textContent = item.name; $('detail-id').textContent = item.id;
  $('detail-phone').textContent = formatPhone(item.phone) || item.phone; $('detail-date').textContent = date(item.createdAt);
  $('detail-amount').textContent = formatMoney(item.totalCents); $('detail-status').textContent = statusLabel(item.status);
  $('detail-games').replaceChildren();
  item.games.forEach((game, i) => {
    const li = document.createElement('li'); appendText(li, 'span', 'detail-game-label', 'Jogo ' + (i + 1));
    const balls = document.createElement('div'); balls.className = 'detail-balls';
    [...game].sort((a, b) => a - b).forEach(number => appendText(balls, 'span', '', formatNumber(number)));
    li.append(balls); $('detail-games').append(li);
  });
  $('manager-detail').showModal(); $('detail-close').focus();
}
function render(result) {
  records = result.items; totalPages = result.pagination.totalPages;
  $('stats-records').textContent = result.pagination.totalItems.toLocaleString('pt-BR');
  $('stats-games').textContent = records.reduce((sum, row) => sum + row.gameCount, 0).toLocaleString('pt-BR');
  $('stats-amount').textContent = formatMoney(records.reduce((sum, row) => sum + row.totalCents, 0));
  $('records-empty').hidden = records.length > 0;
  $('records-table-wrap').hidden = records.length === 0;
  $('records-status').textContent = records.length ? `Exibindo ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + records.length} de ${result.pagination.totalItems} comprovantes.` : 'Nenhum comprovante nesta página.';
  $('manager-page-label').textContent = totalPages ? `Página ${page} de ${totalPages}` : 'Sem páginas';
  for (const item of records) {
    const row = document.createElement('tr'); row.setAttribute('role', 'row');
    const identity = cell(row, 'Participante'); appendText(identity, 'strong', 'record-name', item.name); appendText(identity, 'span', 'record-phone', formatPhone(item.phone) || item.phone);
    const registration = cell(row, 'Registro · Brasília'); appendText(registration, 'span', 'record-date', date(item.createdAt)); appendText(registration, 'span', 'record-id', item.id);
    appendText(cell(row, 'Jogos'), 'span', 'record-count', String(item.gameCount));
    appendText(cell(row, 'Valor'), 'span', 'record-value', formatMoney(item.totalCents));
    appendText(cell(row, 'Situação'), 'span', 'record-status' + (item.status === 'confirmed' ? ' confirmed' : item.status === 'pending_payment' ? '' : ' other'), statusLabel(item.status));
    const button = appendText(cell(row), 'button', 'record-details', 'Ver jogos'); button.type = 'button'; button.setAttribute('aria-label', 'Ver jogos de ' + item.name); button.addEventListener('click', () => showDetail(item));
    $('manager-records-body').append(row);
  }
}
function updateListControls() {
  $('manager-refresh').disabled = listBusy; $('manager-page-size').disabled = listBusy;
  $('manager-prev').disabled = listBusy || page <= 1; $('manager-next').disabled = listBusy || page >= totalPages;
}
async function loadPage() {
  if (!sessionActive() || listBusy) return;
  const version = epoch, currentToken = token;
  activeRequest?.abort(); activeRequest = new AbortController();
  listBusy = true; clearRecords(); $('manager-records-body').setAttribute('aria-busy', 'true'); $('records-loading').hidden = false; updateListControls();
  try {
    const result = await listManagerParticipations(API_BASE_URL, currentToken, page, pageSize, activeRequest.signal);
    if (version !== epoch || !sessionActive()) return;
    if (!result.items.length && result.pagination.totalPages && page > result.pagination.totalPages) {
      page = result.pagination.totalPages; listBusy = false; await loadPage(); return;
    }
    render(result);
  } catch (error) {
    if (version !== epoch || !token) return;
    if (error.status === 401) { showLogin('Sua sessão expirou ou foi encerrada. Entre novamente.'); return; }
    $('records-error-message').textContent = error.message || 'Tente novamente em alguns instantes.'; $('records-error').hidden = false;
    $('records-status').textContent = 'Os registros não foram carregados.';
  } finally {
    if (version === epoch) { listBusy = false; $('records-loading').hidden = true; $('manager-records-body').removeAttribute('aria-busy'); updateListControls(); }
  }
}
$('manager-login-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (loginBusy || Date.now() < retryUntil || !$('manager-login-form').reportValidity()) return;
  const version = ++epoch; activeRequest?.abort(); activeRequest = new AbortController();
  loginBusy = true; message('login-error', ''); message('login-message', '');
  $('manager-email').disabled = true; $('manager-password').disabled = true; $('manager-login-form').setAttribute('aria-busy', 'true'); updateRetry();
  const pending = loginManager(API_BASE_URL, $('manager-email').value, $('manager-password').value, activeRequest.signal);
  $('manager-password').value = '';
  try {
    const result = await pending;
    if (version !== epoch) return;
    token = result.accessToken; expiresAt = Date.now() + result.expiresIn * 1000; retryUntil = 0; clearTimeout(retryTimer);
    $('manager-name').textContent = result.manager.name; $('manager-session-time').textContent = 'Sessão até ' + new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(expiresAt)) + ' · Brasília';
    $('manager-login').hidden = true; $('manager-dashboard').hidden = false; $('manager-logout').hidden = false;
    page = 1; pageSize = 10; $('manager-page-size').value = '10'; $('dashboard-title').focus();
    sessionTimer = setTimeout(() => showLogin('Sua sessão expirou. Entre novamente para continuar.'), result.expiresIn * 1000);
    await loadPage();
  } catch (error) {
    if (version !== epoch) return;
    if (error.status === 429) retryUntil = Date.now() + error.retryAfter * 1000;
    message('login-error', error.status === 401 ? 'E-mail ou senha inválidos. Confira seus dados.' : error.message || 'Não foi possível entrar. Tente novamente.');
  } finally {
    if (version === epoch) { loginBusy = false; $('manager-email').disabled = false; $('manager-password').disabled = false; $('manager-login-form').removeAttribute('aria-busy'); updateRetry(); }
  }
});
$('toggle-password').addEventListener('click', () => {
  const visible = $('manager-password').type === 'password'; $('manager-password').type = visible ? 'text' : 'password';
  $('toggle-password').textContent = visible ? 'Ocultar' : 'Mostrar'; $('toggle-password').setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha'); $('toggle-password').setAttribute('aria-pressed', String(visible));
});
$('manager-logout').addEventListener('click', async () => {
  if (!token) return;
  const previous = token; showLogin('Encerrando sua sessão…'); const version = epoch;
  try { await logoutManager(API_BASE_URL, previous); if (version === epoch) message('login-message', 'Você saiu da conta.'); }
  catch { if (version === epoch) message('login-message', 'Você saiu deste navegador. A sessão no servidor não pôde ser encerrada e expirará automaticamente.'); }
});
$('manager-refresh').addEventListener('click', loadPage); $('manager-retry').addEventListener('click', loadPage);
$('manager-prev').addEventListener('click', () => { if (page > 1 && !listBusy) { page--; loadPage(); } });
$('manager-next').addEventListener('click', () => { if (page < totalPages && !listBusy) { page++; loadPage(); } });
$('manager-page-size').addEventListener('change', () => { const size = Number($('manager-page-size').value); if ([10, 25, 50, 100].includes(size)) { pageSize = size; page = 1; loadPage(); } });
$('detail-close').addEventListener('click', () => $('manager-detail').close());
$('manager-detail').addEventListener('click', event => { if (event.target === $('manager-detail')) { const r = event.target.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) event.target.close(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (token) sessionActive(); updateRetry(); } });
window.addEventListener('pageshow', () => { if (token) sessionActive(); });
clearRecords(); updateRetry();
