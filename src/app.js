import { API_BASE_URL } from './config.js';
import { saveParticipation } from './api.js';
import { PRICE_CENTS, PIX_KEY, WHATSAPP, formatMoney, formatNumber, isClosed, validateGame, normalizeName, normalizePhone, validateParticipant, receiptSnapshot, whatsappText } from './model.js';
import { createReceiptPdf } from './receipt.js';

const $ = id => document.getElementById(id);
const storageKey = 'bolaosena-2026-draft-v1';
const selected = new Set();
let games = [], receipt = null, submissionKey = null, fontsPromise, toastTimer;

function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000); }
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ name: $('participant-name').value, phone: $('participant-phone').value, games, receipt, submissionKey, apiOrigin: API_BASE_URL, savedAt: Date.now() })); }
  catch { toast('Não foi possível salvar o rascunho neste navegador. Baixe o PDF para guardar seus jogos.'); }
}
function invalidateReceipt() {
  receipt = null; submissionKey = null;
  $('save-status').hidden = true;
  $('send-whatsapp').disabled = true;
  $('download-pdf').querySelector('span').textContent = 'Baixar comprovante em PDF';
  $('send-help').textContent = 'Baixe o PDF e anexe-o no WhatsApp junto com o comprovante do Pix. Os arquivos não são enviados automaticamente.';
}
function currentState() { return { name: normalizeName($('participant-name').value), phone: normalizePhone($('participant-phone').value), games }; }
function hasPreparedReceipt() {
  const state = currentState();
  return receipt?.saved === true && receipt.pdfPrepared === true && receipt.snapshot === receiptSnapshot(state.name, state.games, state.phone);
}
function participantChanged() {
  const state = currentState();
  // Autofill and back/forward navigation can emit input without changing the participant.
  if (!receipt || receipt.snapshot !== receiptSnapshot(state.name, state.games, state.phone)) invalidateReceipt();
  showError(''); save(); refreshDeadline();
}
function showError(message) { $('form-error').textContent = message; $('form-error').hidden = !message; }
function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (!data || typeof data !== 'object') return;
    if (typeof data.name === 'string') $('participant-name').value = data.name.slice(0, 100);
    if (typeof data.phone === 'string') $('participant-phone').value = data.phone.slice(0, 25);
    if (data.apiOrigin === API_BASE_URL && typeof data.submissionKey === 'string' && /^[0-9a-f-]{36}$/i.test(data.submissionKey)) submissionKey = data.submissionKey;
    if (Array.isArray(data.games)) games = data.games.filter(validateGame).map(g => [...g].sort((a, b) => a - b));
    if (data.apiOrigin === API_BASE_URL && data.receipt?.saved === true && typeof data.receipt.id === 'string' && /^BS26-[A-Z0-9-]{8,50}$/.test(data.receipt.id) && Number.isFinite(Date.parse(data.receipt.createdAt)) && data.receipt.snapshot === receiptSnapshot($('participant-name').value, games, $('participant-phone').value)) {
      receipt = { ...data.receipt, ...currentState(), games: games.map(g => [...g]) };
      showSavedStatus();
    }
  } catch { /* A damaged or unavailable local draft does not prevent using the page. */ }
}
function renderSelection() {
  const closed = isClosed();
  for (const button of $('number-grid').children) {
    const active = selected.has(Number(button.dataset.number));
    button.setAttribute('aria-pressed', String(active));
    button.disabled = closed || (selected.size === 6 && !active);
  }
  $('selection-count').textContent = `${selected.size} de 6`;
  $('selection-count').classList.toggle('complete', selected.size === 6);
  $('selected-balls').replaceChildren();
  const numbers = [...selected].sort((a, b) => a - b);
  for (let i = 0; i < 6; i++) {
    const ball = document.createElement('span');
    ball.className = 'selected-ball' + (numbers[i] ? '' : ' placeholder');
    ball.textContent = numbers[i] ? formatNumber(numbers[i]) : '·';
    ball.setAttribute('aria-label', numbers[i] ? `Dezena ${formatNumber(numbers[i])}` : 'Dezena não selecionada');
    $('selected-balls').append(ball);
  }
  $('clear-selection').disabled = !selected.size || closed;
  $('add-game').disabled = selected.size !== 6 || closed;
  const remaining = 6 - selected.size;
  $('selection-message').textContent = closed ? 'O prazo para adicionar jogos encerrou.' : remaining ? `Selecione mais ${remaining} ${remaining === 1 ? 'dezena' : 'dezenas'} para adicionar um jogo.` : 'Tudo certo! Adicione este jogo à sua lista.';
}
function renderGames() {
  $('games-list').replaceChildren();
  games.forEach((game, i) => {
    const row = document.createElement('div'); row.className = 'game-row';
    const index = document.createElement('span'); index.className = 'game-index'; index.textContent = `Jogo ${String(i + 1).padStart(2, '0')}`;
    const balls = document.createElement('div'); balls.className = 'game-balls';
    for (const number of game) { const ball = document.createElement('span'); ball.className = 'game-ball'; ball.textContent = formatNumber(number); balls.append(ball); }
    const price = document.createElement('span'); price.className = 'game-value'; price.textContent = formatMoney(PRICE_CENTS);
    const remove = document.createElement('button'); remove.className = 'icon-button'; remove.setAttribute('aria-label', `Excluir jogo ${i + 1}`); remove.title = `Excluir jogo ${i + 1}`;
    remove.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7"/></svg>';
    remove.addEventListener('click', () => { games.splice(i, 1); invalidateReceipt(); renderGames(); save(); toast('Jogo excluído. O valor total foi atualizado.'); });
    row.append(index, balls, price, remove); $('games-list').append(row);
  });
  $('games-count').textContent = games.length;
  $('empty-games').hidden = games.length > 0;
  $('clear-games').hidden = games.length === 0;
  const [whole, decimals] = formatMoney(games.length * PRICE_CENTS).split(',');
  $('total').replaceChildren(document.createTextNode(whole));
  const fraction = document.createElement('span'); fraction.textContent = ',' + decimals; $('total').append(fraction);
  $('summary-quantity').textContent = games.length ? `${games.length} ${games.length === 1 ? 'jogo' : 'jogos'} × R$ 6,00` : 'Nenhum jogo';
}
function refreshDeadline() {
  $('closed-banner').hidden = !isClosed(); renderSelection();
  const prepared = hasPreparedReceipt();
  $('send-whatsapp').disabled = isClosed() || !prepared;
  for (const button of document.querySelectorAll('.steps li')) button.classList.remove('step-current');
  document.querySelectorAll('.steps li')[prepared ? 2 : games.length ? 1 : 0].classList.add('step-current');
}
function checkUnaddedSelection() {
  if (!selected.size) return true;
  showError('Você tem dezenas selecionadas que ainda não foram adicionadas. Adicione o jogo ou limpe a seleção antes de gerar o PDF.');
  $('montar').scrollIntoView({ behavior: 'smooth', block: 'center' }); return false;
}
function toBase64(bytes) {
  let binary = ''; const data = new Uint8Array(bytes);
  for (let start = 0; start < data.length; start += 8192) binary += String.fromCharCode(...data.subarray(start, start + 8192));
  return btoa(binary);
}
function loadFonts() {
  if (!fontsPromise) fontsPromise = Promise.all(['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map(async filename => {
    const response = await fetch(`/assets/${filename}`);
    if (!response.ok) throw new Error('Não foi possível carregar as fontes do PDF.');
    return toBase64(await response.arrayBuffer());
  })).catch(error => { fontsPromise = null; throw error; });
  return fontsPromise;
}
function showSavedStatus() {
  $('save-status').textContent = `Jogos gravados · ${receipt.id}. Aguardando conferência do pagamento.`;
  $('save-status').hidden = false;
  if (hasPreparedReceipt()) {
    $('download-pdf').querySelector('span').textContent = 'Baixar PDF novamente';
    $('send-help').textContent = `PDF ${receipt.id} preparado. No WhatsApp, anexe esse PDF e o comprovante do Pix manualmente.`;
  }
}
async function getReceipt() {
  const state = currentState(), snapshot = receiptSnapshot(state.name, state.games, state.phone);
  if (receipt?.saved && receipt.snapshot === snapshot) return receipt;
  submissionKey ||= crypto.randomUUID(); save();
  const savedReceipt = await saveParticipation(API_BASE_URL, { ...state, submissionKey });
  receipt = { ...savedReceipt, snapshot }; save(); showSavedStatus();
  return receipt;
}

for (let n = 1; n <= 60; n++) {
  const button = document.createElement('button'); button.className = 'number-button'; button.dataset.number = n; button.textContent = formatNumber(n);
  button.setAttribute('aria-label', `Dezena ${formatNumber(n)}`); button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    if (isClosed()) { refreshDeadline(); toast('O prazo para novos jogos encerrou.'); return; }
    if (selected.has(n)) selected.delete(n); else if (selected.size < 6) selected.add(n);
    showError(''); renderSelection();
  });
  $('number-grid').append(button);
}
$('clear-selection').addEventListener('click', () => { selected.clear(); renderSelection(); showError(''); });
$('add-game').addEventListener('click', () => {
  if (isClosed()) { refreshDeadline(); toast('O prazo para novos jogos encerrou.'); return; }
  const game = [...selected].sort((a, b) => a - b);
  if (!validateGame(game)) return;
  const duplicate = games.some(g => g.join(',') === game.join(','));
  games.push(game); selected.clear(); invalidateReceipt(); renderSelection(); renderGames(); refreshDeadline(); save(); showError('');
  toast(duplicate ? 'Jogo repetido adicionado. Confira se deseja manter os dois na lista.' : `Jogo ${games.length} adicionado. Você já pode montar outro ou baixar o PDF.`);
});
$('clear-games').addEventListener('click', () => {
  if (!confirm('Excluir todos os jogos deste rascunho?')) return;
  games = []; selected.clear(); invalidateReceipt(); renderGames(); refreshDeadline(); save(); toast('Jogos excluídos deste navegador.');
});
$('participant-name').addEventListener('input', participantChanged);
$('participant-phone').addEventListener('input', participantChanged);
$('copy-pix').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(PIX_KEY); toast('Chave Pix copiada: 11979830357'); $('copy-pix').querySelector('span').textContent = 'Chave copiada!'; setTimeout(() => { $('copy-pix').querySelector('span').textContent = 'Copiar chave Pix'; }, 3500); }
  catch { toast('Copie a chave Pix: 11979830357'); }
});
$('download-pdf').addEventListener('click', async () => {
  showError(''); if (!checkUnaddedSelection()) return;
  const state = currentState(), error = validateParticipant(state);
  if (error) { showError(error); if (normalizeName(state.name).length < 2) $('participant-name').focus(); else if (!normalizePhone(state.phone)) $('participant-phone').focus(); else if (!games.length) $('montar').scrollIntoView({ behavior: 'smooth' }); return; }
  const button = $('download-pdf'); button.disabled = true; button.querySelector('span').textContent = 'Preparando PDF…';
  document.querySelector('.main-column').inert = true;
  try {
    if (!window.jspdf?.jsPDF) throw new Error('O gerador de PDF não carregou. Atualize a página e tente novamente.');
    const [regular, bold] = await loadFonts();
    // Recheck after loading so edits made during the request cannot change the receipt silently.
    const latestError = validateParticipant(currentState());
    if (latestError || selected.size) throw new Error(latestError || 'Adicione ou limpe as dezenas selecionadas antes de gerar o PDF.');
    button.querySelector('span').textContent = 'Gravando seus jogos…';
    const savedReceipt = await getReceipt();
    button.querySelector('span').textContent = 'Preparando PDF…';
    const pdf = createReceiptPdf(window.jspdf.jsPDF, savedReceipt, regular, bold);
    // Persist before handing off the file: mobile browsers may open it and reload this page.
    const previouslyPrepared = savedReceipt.pdfPrepared === true;
    savedReceipt.pdfPrepared = true; save(); refreshDeadline();
    try {
      await pdf.save(`BolaoSena-${savedReceipt.id}.pdf`, { returnPromise: true });
    } catch (error) {
      savedReceipt.pdfPrepared = previouslyPrepared; save(); refreshDeadline();
      throw error;
    }
    button.querySelector('span').textContent = 'Baixar PDF novamente';
    $('send-help').textContent = `PDF ${savedReceipt.id} preparado. No WhatsApp, anexe esse PDF e o comprovante do Pix manualmente.`;
    toast('Jogos gravados e PDF preparado! Envie os dois comprovantes ao organizador.');
  } catch (error) { showError(error.message || 'Não foi possível gerar o PDF. Tente novamente.'); button.querySelector('span').textContent = 'Baixar comprovante em PDF'; }
  finally { button.disabled = false; document.querySelector('.main-column').inert = false; }
});
$('send-whatsapp').addEventListener('click', () => {
  if (isClosed()) { refreshDeadline(); toast('O prazo para envio de novos jogos encerrou.'); return; }
  if (!hasPreparedReceipt() || validateParticipant(currentState()) || !checkUnaddedSelection()) return;
  window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(whatsappText(receipt))}`, '_blank', 'noopener,noreferrer');
});
const rules = $('rules-dialog');
$('rules-open').addEventListener('click', () => rules.showModal());
for (const id of ['rules-close', 'rules-understood']) $(id).addEventListener('click', () => rules.close());
rules.addEventListener('click', event => { if (event.target === rules) { const rect = rules.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) rules.close(); } });
window.addEventListener('storage', event => { if (event.key === storageKey) toast('O rascunho mudou em outra aba. Atualize esta página antes de continuar.'); });
restore(); renderGames(); refreshDeadline();
setInterval(refreshDeadline, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDeadline(); });

