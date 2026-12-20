import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleParticipationRequest } from '../server/participations.js';
import { DEADLINE, normalizePhone, receiptSnapshot } from '../lib/model.js';

const schema = readFileSync(new URL('../drizzle/0000_moaning_bug.sql', import.meta.url), 'utf8');
const payload = () => ({ name: 'Participante de Teste', phone: '(11) 99999-0000', games: [[60, 2, 3, 4, 5, 1]], submissionKey: crypto.randomUUID() });
const request = (data, origin = 'https://bolaosena.example') => new Request('https://bolaosena.example/api/participations', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(data) });
function adapter(sqlite) {
  return { prepare: sql => ({ bind: (...values) => ({ first: async () => sqlite.prepare(sql).get(...values) ?? null, run: async () => sqlite.prepare(sql).run(...values) }) }) };
}
function fixture(path = ':memory:') { const sql = new DatabaseSync(path); sql.exec(schema); return { sql, db: adapter(sql) }; }
const beforeDeadline = DEADLINE - 86400000;

test('contato obrigatório aceita celular, fixo com DDD e formato internacional', () => {
  assert.equal(normalizePhone('(11) 99999-0000'), '+5511999990000');
  assert.equal(normalizePhone('(11) 3333-4444'), '+551133334444');
  assert.equal(normalizePhone('+55 11 99999-0000'), '+5511999990000');
  assert.equal(normalizePhone('+1 (212) 555-0123'), '+12125550123');
  for (const invalid of ['', '99999-0000', 'texto11999990000', '00000000000']) assert.equal(normalizePhone(invalid), '');
  assert.notEqual(receiptSnapshot('Teste', [[1, 2, 3, 4, 5, 6]], '11999990000'), receiptSnapshot('Teste', [[1, 2, 3, 4, 5, 6]], '11999990001'));
});
test('grava nome, contato, jogos, total e status pendente de forma durável', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'bolaosena-db-')), 'records.sqlite');
  const { sql, db } = fixture(path);
  const response = await handleParticipationRequest(request(payload()), db, beforeDeadline);
  assert.equal(response.status, 201);
  const { receipt } = await response.json();
  assert.equal(receipt.phone, '+5511999990000'); assert.equal(receipt.totalCents, 600);
  assert.equal(receipt.status, 'pending_payment'); assert.equal(receipt.saved, true);
  assert.deepEqual(receipt.games, [[1, 2, 3, 4, 5, 60]]);
  sql.close();
  const reopened = new DatabaseSync(path);
  const stored = reopened.prepare('SELECT * FROM participations WHERE id = ?').get(receipt.id);
  assert.equal(stored.name, 'Participante de Teste'); assert.equal(stored.phone, receipt.phone);
  assert.equal(stored.game_count, 1); assert.equal(stored.created_at, new Date(beforeDeadline).toISOString());
  reopened.close();
});
test('tentativas repetidas do mesmo envio criam apenas um registro', async () => {
  const { sql, db } = fixture(), data = payload();
  const first = await (await handleParticipationRequest(request(data), db, beforeDeadline)).json();
  const secondResponse = await handleParticipationRequest(request(data), db, beforeDeadline + 1000);
  assert.equal(secondResponse.status, 200);
  const second = await secondResponse.json(); assert.deepEqual(second, first);
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM participations').get().count, 1);
  sql.close();
});
test('mesma chave com outros dados é rejeitada sem sobrescrever', async () => {
  const { sql, db } = fixture(), data = payload();
  await handleParticipationRequest(request(data), db, beforeDeadline);
  const response = await handleParticipationRequest(request({ ...data, phone: '11999990001' }), db, beforeDeadline);
  assert.equal(response.status, 409);
  assert.equal(sql.prepare('SELECT phone FROM participations').get().phone, '+5511999990000'); sql.close();
});
test('contato ausente e jogos inválidos não gravam registros', async () => {
  const { sql, db } = fixture();
  for (const data of [{ ...payload(), phone: '' }, { ...payload(), name: '' }, { ...payload(), games: [[1, 1, 2, 3, 4, 5]] }, { ...payload(), games: [] }]) {
    assert.equal((await handleParticipationRequest(request(data), db, beforeDeadline)).status, 400);
  }
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM participations').get().count, 0); sql.close();
});
test('prazo é validado no servidor; repetição de registro anterior continua disponível', async () => {
  const { sql, db } = fixture(), data = payload();
  await handleParticipationRequest(request(data), db, beforeDeadline);
  assert.equal((await handleParticipationRequest(request(payload()), db, DEADLINE)).status, 410);
  assert.equal((await handleParticipationRequest(request(data), db, DEADLINE + 1)).status, 200);
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM participations').get().count, 1); sql.close();
});
test('origem externa e leitura pública dos registros são bloqueadas', async () => {
  const { sql, db } = fixture();
  assert.equal((await handleParticipationRequest(request(payload(), 'https://outro.example'), db, beforeDeadline)).status, 403);
  assert.equal((await handleParticipationRequest(new Request('https://bolaosena.example/api/participations'), db, beforeDeadline)).status, 405); sql.close();
});
test('falha no banco é informada, sem afirmar que os jogos foram gravados', async () => {
  const response = await handleParticipationRequest(request(payload()), { prepare: () => { throw new Error('offline'); } }, beforeDeadline);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).receipt, undefined);
});
