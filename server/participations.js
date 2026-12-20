import { DEADLINE, PRICE_CENTS, normalizeName, normalizePhone, validateParticipant } from '../lib/model.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
const receiptFor = row => ({ id: row.id, name: row.name, phone: row.phone, games: JSON.parse(row.games_json), createdAt: row.created_at, status: row.status, totalCents: row.total_cents, saved: true });
const matches = (row, data, gamesJson) => row.name === data.name && row.phone === data.phone && row.games_json === gamesJson;
const findByKey = (db, key) => db.prepare('SELECT id, name, phone, games_json, total_cents, status, created_at FROM participations WHERE submission_key = ?').bind(key).first();

export async function handleParticipationRequest(request, db, now = Date.now()) {
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'Origem não permitida.' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Envie os dados em JSON.' }, 415);
  if (!db) return json({ error: 'A gravação está temporariamente indisponível. Tente novamente.' }, 503);
  let input;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'Informe os dados dos jogos.' }, 400);
    const parts = []; let length = 0;
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      length += value.byteLength;
      if (length > 131072) { await reader.cancel(); return json({ error: 'Envie menos jogos por comprovante.' }, 413); }
      parts.push(value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
    input = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return json({ error: 'Os dados enviados são inválidos.' }, 400); }
  if (!input || typeof input.name !== 'string' || typeof input.phone !== 'string' || typeof input.submissionKey !== 'string') return json({ error: 'Informe nome, contato e jogos válidos.' }, 400);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.submissionKey)) return json({ error: 'Identificador de envio inválido. Atualize a página.' }, 400);
  const data = { name: normalizeName(input.name), phone: normalizePhone(input.phone), games: input.games };
  const error = validateParticipant(data);
  if (error) return json({ error }, 400);
  const gamesJson = JSON.stringify(data.games.map(game => [...game].sort((a, b) => a - b)));
  try {
    let row = await findByKey(db, input.submissionKey);
    if (row) return matches(row, data, gamesJson) ? json({ receipt: receiptFor(row) }) : json({ error: 'Este envio já foi usado com outros dados. Gere um novo comprovante.' }, 409);
    if (now >= DEADLINE) return json({ error: 'O prazo para gravar novos jogos encerrou em 28/12/2026 às 12h (Brasília).' }, 410);
    const id = `BS26-${crypto.randomUUID().toUpperCase()}`;
    await db.prepare('INSERT INTO participations (id, submission_key, name, phone, games_json, game_count, total_cents, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(submission_key) DO NOTHING')
      .bind(id, input.submissionKey, data.name, data.phone, gamesJson, data.games.length, data.games.length * PRICE_CENTS, 'pending_payment', new Date(now).toISOString()).run();
    row = await findByKey(db, input.submissionKey);
    if (!row) throw new Error('Record missing after insert');
    if (!matches(row, data, gamesJson)) return json({ error: 'Este envio já foi usado com outros dados. Gere um novo comprovante.' }, 409);
    return json({ receipt: receiptFor(row) }, row.id === id ? 201 : 200);
  } catch {
    return json({ error: 'Não foi possível gravar os jogos agora. Seus dados continuam neste navegador. Tente novamente.' }, 503);
  }
}
