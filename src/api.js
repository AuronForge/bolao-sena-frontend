import { PRICE_CENTS, receiptSnapshot, validateParticipant } from './model.js';

export async function saveParticipation(apiBaseUrl, data, fetchImpl = fetch, poolId = null) {
  let response;
  try {
    response = await fetchImpl(`${apiBaseUrl}${poolId ? "/api/pools/" + encodeURIComponent(poolId) : "/api"}/participations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(20000),
    });
  } catch { throw new Error('Não foi possível conectar à API para gravar os jogos. Seus dados foram mantidos neste navegador. Tente novamente.'); }
  let result;
  try { result = await response.json(); } catch { throw new Error('A API não retornou uma confirmação válida. Seus dados foram mantidos. Tente novamente.'); }
  if (!response.ok) throw new Error(result.error || 'Não foi possível gravar os jogos. Tente novamente.');
  const receipt = result.receipt;
  if ((poolId && receipt?.poolId !== poolId) || !receipt?.saved || typeof receipt.id !== 'string' || !/^BS26-[A-Z0-9-]{8,50}$/.test(receipt.id) || !Number.isFinite(Date.parse(receipt.createdAt)) || !['pending_payment', 'confirmed', 'cancelled'].includes(receipt.status) || validateParticipant(receipt) || receipt.totalCents !== data.games.length * PRICE_CENTS || receiptSnapshot(receipt.name, receipt.games, receipt.phone) !== receiptSnapshot(data.name, data.games, data.phone)) {
    throw new Error('A gravação não foi confirmada com os dados enviados. Tente novamente.');
  }
  return receipt;
}

