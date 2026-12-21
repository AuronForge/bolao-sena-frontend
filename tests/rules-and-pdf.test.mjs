import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { jsPDF } from 'jspdf';
import { DEADLINE, isClosed, validateGame, validateParticipant, receiptSnapshot, whatsappText, formatMoney, normalizeName } from '../src/model.js';
import { configurePool, currentPool } from '../src/pool-context.js';
import { createReceiptPdf } from '../src/receipt.js';

const game = [1, 10, 21, 33, 45, 60];
const base = { id: 'BS26-TESTE-12345678', name: 'João da Conceição e André Luís', phone: '(11) 99999-0000', createdAt: '2026-12-20T14:50:00.000Z', games: [game] };
test('cada jogo precisa de exatamente seis inteiros distintos de 01 a 60', () => {
  assert.equal(validateGame(game), true);
  for (const invalid of [[1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6, 7], [1, 1, 3, 4, 5, 6], [0, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 61], [1, 2, 3, 4, 5, 5.5], ['1', 2, 3, 4, 5, 6], null]) assert.equal(validateGame(invalid), false);
});
test('prazo fecha exatamente ao meio-dia de Brasília em 28/12', () => {
  assert.equal(DEADLINE, Date.parse('2026-12-28T15:00:00.000Z'));
  assert.equal(isClosed(DEADLINE - 1), false);
  assert.equal(isClosed(DEADLINE), true);
  assert.equal(isClosed(DEADLINE + 1), true);
});
test('PDF exige nome, contato e jogos válidos sem depender de caixa de aceite', () => {
  assert.equal(validateParticipant(base), null);
  for (const invalid of [{ ...base, name: '' }, { ...base, phone: '' }, { ...base, games: [] }, { ...base, games: [[1, 1, 3, 4, 5, 6]] }]) assert.ok(validateParticipant(invalid));
});
test('nome é normalizado e a identidade do comprovante acompanha os jogos', () => {
  assert.equal(normalizeName('  João  da\nConceição  '), 'João da Conceição');
  assert.equal(receiptSnapshot('  João ', [game]), receiptSnapshot('João', [[...game].reverse()]));
  assert.notEqual(receiptSnapshot('João', [game]), receiptSnapshot('João', [game, game]));
});
test('mensagem de WhatsApp contém total, identificador e conferência manual', () => {
  const text = whatsappText({ ...base, games: [game, game, game] });
  assert.ok(text.includes('R$ 18,00'));
  assert.ok(text.includes(base.id));
  assert.ok(text.includes('confirm'));
  assert.ok(text.includes('28/12/2026 às 12h'));
  assert.equal(formatMoney(600).replace(/\s/gu, ''), 'R$6,00');
});
const regular = readFileSync(new URL('../public/assets/DejaVuSans.ttf', import.meta.url)).toString('base64');
const bold = readFileSync(new URL('../public/assets/DejaVuSans-Bold.ttf', import.meta.url)).toString('base64');
const temp = mkdtempSync(join(tmpdir(), 'bolaosena-pdf-'));
function inspect(receipt, filename) {
  const pdf = createReceiptPdf(jsPDF, receipt, regular, bold);
  const file = join(temp, filename);
  writeFileSync(file, Buffer.from(pdf.output('arraybuffer')));
  const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
  return { pdf, file, text };
}
test('PDF mantém acentos, seis dezenas, Pix, total e status correto', () => {
  const { text, pdf } = inspect(base, 'um-jogo.pdf');
  assert.match(text, /João da Conceição e André Luís/);
  assert.match(text, /Contato: \(11\) 99999-0000/);
  assert.match(text, /José Eduardo Trindade e Marques/);
  assert.match(text, /11979830357/);
  assert.match(text, /AGUARDANDO CONFIRMAÇÃO/);
  assert.match(text, /Total: R\$\s*6,00/);
  assert.match(text, /01\s+10\s+21\s+33\s+45\s+60/);
  assert.match(text, /28\/12\/2026 às 12h/);
  assert.match(text, /dividido igualmente/);
  assert.equal(pdf.getNumberOfPages(), 1);
});
test('PDF pagina muitos jogos sem omitir o último ou o total', () => {
  const games = Array.from({ length: 75 }, (_, i) => [1, 2, 3, 4, 5, 6 + i % 55]);
  const { text, pdf } = inspect({ ...base, games }, 'muitos-jogos.pdf');
  assert.ok(pdf.getNumberOfPages() >= 6);
  assert.match(text, /75 jogos de 6 dezenas/);
  assert.match(text, /Total: R\$\s*450,00/);
  assert.match(text, /Página 1 de/);
  assert.match(text, /PARTILHA DO PRÊMIO/);
});
test('nome de cem caracteres não excede a página', () => {
  const { text } = inspect({ ...base, name: 'Álvaro da Conceição '.repeat(6).slice(0, 100) }, 'nome-longo.pdf');
  assert.match(text, /AGUARDANDO CONFIRMAÇÃO/);
  assert.match(text, /Total: R\$\s*6,00/);
});


test('PDF de outro bolão usa nome, prazo, Pix, favorecido e WhatsApp correspondentes', () => {
  const original = { ...currentPool };
  try {
    configurePool({ ...original, id: 'pool-team', name: 'Bolão da Equipe São João', deadline: '2026-12-30T15:30:00.000Z', pixKey: 'equipe@example.invalid', beneficiary: 'Organizador da Equipe', whatsapp: '5511988880000' });
    const { text } = inspect({ ...base, poolId: 'pool-team' }, 'outro-bolao.pdf');
    assert.match(text, /Bolão da Equipe São João/); assert.match(text, /equipe@example.invalid/); assert.match(text, /Organizador da Equipe/); assert.match(text, /5511988880000/); assert.match(text, /30\/12\/2026 às 12:30/);
    assert.equal(text.includes('11979830357'), false); assert.equal(text.includes('28/12/2026'), false);
  } finally { configurePool(original); }
});

test('Pix e favorecido longos paginam sem ultrapassar a área do PDF', () => {
  const original = { ...currentPool };
  try {
    configurePool({ ...original, id: 'long-pool', pixKey: 'x'.repeat(254), beneficiary: 'Favorecido ' + 'de Teste '.repeat(9), name: 'Bolão de teste com dados longos' });
    const { file, text } = inspect({ ...base, games: Array.from({ length: 8 }, () => game) }, 'dados-longos.pdf');
    assert.match(text, /PARTILHA DO PRÊMIO/);
    const box = execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8' });
    for (const match of box.matchAll(/yMax="([\d.]+)"/g)) assert.ok(Number(match[1]) < 835, 'Texto fora da página');
  } finally { configurePool(original); }
});
