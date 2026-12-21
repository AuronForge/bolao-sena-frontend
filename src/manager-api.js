import { PRICE_CENTS, validateGame } from './model.js';

export class ManagerApiError extends Error {
  constructor(message, status = 0, retryAfter = 0) { super(message); this.status = status; this.retryAfter = retryAfter; }
}
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;
const validManager = value => value && text(value.id, 100) && text(value.name, 100) && text(value.email, 254) && value.role === 'manager';
async function request(api, path, { token, body, method = 'GET', signal, expectNoContent = false } = {}, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(api + path, {
      method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
    });
  } catch { throw new ManagerApiError('Não foi possível conectar ao serviço. Confira sua conexão e tente novamente.'); }
  if (response.status === 204 && response.ok) return null;
  if (expectNoContent && response.ok) throw new ManagerApiError('O encerramento da sessão não foi confirmado pelo serviço.');
  let result;
  try { result = await response.json(); }
  catch { throw new ManagerApiError('O serviço não retornou uma resposta válida. Tente novamente.', response.status); }
  if (!response.ok) {
    const seconds = Number(response.headers.get('Retry-After') ?? result?.retryAfter);
    const retryAfter = Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86400 ? seconds : 900;
    throw new ManagerApiError(text(result?.error, 300) ? result.error : 'Não foi possível concluir a solicitação.', response.status, response.status === 429 ? retryAfter : 0);
  }
  return result;
}

export async function loginManager(api, email, password, signal, fetchImpl = fetch) {
  const result = await request(api, '/api/auth/login', { method: 'POST', body: { email: email.trim().toLowerCase(), password }, signal }, fetchImpl);
  if (!result || !/^bs_mgr_[a-f0-9]{64}$/.test(result.accessToken ?? '') || result.tokenType !== 'Bearer' || !Number.isInteger(result.expiresIn) || result.expiresIn < 1 || result.expiresIn > 3600 || !validManager(result.manager)) {
    throw new ManagerApiError('O serviço não confirmou uma sessão válida. Tente novamente.');
  }
  return result;
}

export async function listManagerParticipations(api, token, page, pageSize, signal, fetchImpl = fetch) {
  const result = await request(api, `/api/admin/participations?page=${page}&pageSize=${pageSize}`, { token, signal }, fetchImpl);
  const p = result?.pagination;
  if (!p || p.page !== page || p.pageSize !== pageSize || !Number.isSafeInteger(p.totalItems) || p.totalItems < 0 || p.totalPages !== Math.ceil(p.totalItems / pageSize) || !Array.isArray(result.items) || result.items.length !== Math.max(0, Math.min(pageSize, p.totalItems - (page - 1) * pageSize))) {
    throw new ManagerApiError('A lista recebida está incompleta ou inválida. Tente novamente.');
  }
  if (result.items.some(item => !item || !text(item.id, 100) || !text(item.name, 100) || !text(item.phone, 30) || !text(item.status, 100) || !Number.isFinite(Date.parse(item.createdAt)) || !Array.isArray(item.games) || !item.games.length || !item.games.every(validateGame) || item.gameCount !== item.games.length || item.totalCents !== item.gameCount * PRICE_CENTS)) {
    throw new ManagerApiError('Um registro não pôde ser conferido. Tente atualizar a lista.');
  }
  return result;
}

export function logoutManager(api, token, fetchImpl = fetch) {
  return request(api, '/api/auth/logout', { token, method: 'POST', expectNoContent: true }, fetchImpl);
}
