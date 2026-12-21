import { validPool, validPoolId } from "./pool-context.js";
import { PRICE_CENTS, validateGame } from "./model.js";

export class ManagerApiError extends Error {
  constructor(message, status = 0, retryAfter = 0) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
const text = (value, max) =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const validManager = (value) =>
  value &&
  text(value.id, 100) &&
  text(value.name, 100) &&
  text(value.email, 254) &&
  value.role === "manager";
async function request(
  api,
  path,
  { token, body, method = "GET", signal, expectNoContent = false } = {},
  fetchImpl = fetch,
) {
  let response;
  try {
    response = await fetchImpl(api + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
        : AbortSignal.timeout(20000),
    });
  } catch {
    throw new ManagerApiError(
      "Não foi possível conectar ao serviço. Confira sua conexão e tente novamente.",
    );
  }
  if (response.status === 204 && response.ok) return null;
  if (expectNoContent && response.ok)
    throw new ManagerApiError(
      "O encerramento da sessão não foi confirmado pelo serviço.",
    );
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ManagerApiError(
      "O serviço não retornou uma resposta válida. Tente novamente.",
      response.status,
    );
  }
  if (!response.ok) {
    const seconds = Number(
      response.headers.get("Retry-After") ?? result?.retryAfter,
    );
    const retryAfter =
      Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86400
        ? seconds
        : 900;
    throw new ManagerApiError(
      text(result?.error, 300)
        ? result.error
        : "Não foi possível concluir a solicitação.",
      response.status,
      response.status === 429 ? retryAfter : 0,
    );
  }
  return result;
}

export async function loginManager(
  api,
  email,
  password,
  signal,
  fetchImpl = fetch,
) {
  const result = await request(
    api,
    "/api/auth/login",
    {
      method: "POST",
      body: { email: email.trim().toLowerCase(), password },
      signal,
    },
    fetchImpl,
  );
  if (
    !result ||
    !/^bs_mgr_[a-f0-9]{64}$/.test(result.accessToken ?? "") ||
    result.tokenType !== "Bearer" ||
    !Number.isInteger(result.expiresIn) ||
    result.expiresIn < 1 ||
    result.expiresIn > 3600 ||
    !validManager(result.manager)
  ) {
    throw new ManagerApiError(
      "O serviço não confirmou uma sessão válida. Tente novamente.",
    );
  }
  return result;
}

export async function listManagerParticipations(
  api,
  token,
  page,
  pageSize,
  signal,
  fetchImpl = fetch,
  poolId = null,
) {
  const result = await request(
    api,
    `/api/admin${poolId ? "/pools/" + encodeURIComponent(poolId) : ""}/participations?page=${page}&pageSize=${pageSize}`,
    { token, signal },
    fetchImpl,
  );
  const p = result?.pagination;
  if (
    !p ||
    p.page !== page ||
    p.pageSize !== pageSize ||
    !Number.isSafeInteger(p.totalItems) ||
    p.totalItems < 0 ||
    p.totalPages !== Math.ceil(p.totalItems / pageSize) ||
    !Array.isArray(result.items) ||
    result.items.length !==
      Math.max(0, Math.min(pageSize, p.totalItems - (page - 1) * pageSize))
  ) {
    throw new ManagerApiError(
      "A lista recebida está incompleta ou inválida. Tente novamente.",
    );
  }
  if (
    result.items.some(
      (item) =>
        !item ||
        (poolId && (!Number.isSafeInteger(item.version) || item.version < 1)) ||
        !text(item.id, 100) ||
        !text(item.name, 100) ||
        !text(item.phone, 30) ||
        !text(item.status, 100) ||
        !Number.isFinite(Date.parse(item.createdAt)) ||
        !Array.isArray(item.games) ||
        !item.games.length ||
        !item.games.every(validateGame) ||
        item.gameCount !== item.games.length ||
        item.totalCents !== item.gameCount * PRICE_CENTS,
    )
  ) {
    throw new ManagerApiError(
      "Um registro não pôde ser conferido. Tente atualizar a lista.",
    );
  }
  return result;
}

export function logoutManager(api, token, fetchImpl = fetch) {
  return request(
    api,
    "/api/auth/logout",
    { token, method: "POST", expectNoContent: true },
    fetchImpl,
  );
}

export async function listManagerPools(
  api,
  token,
  page = 1,
  signal,
  fetchImpl = fetch,
) {
  const result = await request(
    api,
    "/api/admin/pools?page=" + page,
    { token, signal },
    fetchImpl,
  );
  const p = result?.pagination;
  if (
    !p ||
    p.page !== page ||
    p.pageSize !== 20 ||
    !Number.isSafeInteger(p.totalItems) ||
    p.totalItems < 0 ||
    p.totalPages !== Math.ceil(p.totalItems / 20) ||
    !Array.isArray(result.items) ||
    result.items.length !==
      Math.max(0, Math.min(20, p.totalItems - (page - 1) * 20)) ||
    !result.items.every(validPrivatePool)
  )
    throw new ManagerApiError("A lista de bolões recebida é inválida.");
  return result;
}
function validPrivatePool(pool) {
  return (
    validPool(pool) && Number.isSafeInteger(pool.version) && pool.version > 0
  );
}
function poolPath(id) {
  if (!validPoolId(id)) throw new ManagerApiError("Bolão inválido.");
  return "/api/admin/pools/" + encodeURIComponent(id);
}
export async function saveManagerPool(api, token, data, id = null) {
  const result = await request(api, id ? poolPath(id) : "/api/admin/pools", {
    token,
    method: id ? "PUT" : "POST",
    body: data,
  });
  if (!validPrivatePool(result?.pool) || (id && result.pool.id !== id))
    throw new ManagerApiError(
      "A gravação do bolão não foi confirmada. Atualize a lista antes de tentar novamente.",
    );
  return result.pool;
}
export async function changeManagerPoolState(api, token, id, version, status) {
  const result = await request(api, poolPath(id), {
    token,
    method: "PATCH",
    body: { version, status },
  });
  if (
    !validPrivatePool(result?.pool) ||
    result.pool.id !== id ||
    result.pool.status !== status
  )
    throw new ManagerApiError(
      "A situação do bolão não foi confirmada. Atualize a lista.",
    );
  return result.pool;
}
export async function changeManagerParticipation(
  api,
  token,
  poolId,
  record,
  status,
  reason,
) {
  const result = await request(
    api,
    poolPath(poolId) + "/participations/" + encodeURIComponent(record.id),
    {
      token,
      method: "PATCH",
      body: { version: record.version, status, reason },
    },
  );
  if (
    result?.participation?.id !== record.id ||
    result.participation.status !== status ||
    result.participation.version !== record.version + 1
  )
    throw new ManagerApiError(
      "A alteração não foi confirmada. Atualize os registros antes de tentar novamente.",
    );
  return result.participation;
}
export async function getManagerHistory(api, token, poolId, id) {
  const result = await request(
    api,
    poolPath(poolId) + "/participations/" + encodeURIComponent(id) + "/history",
    { token },
  );
  if (
    !Array.isArray(result?.items) ||
    result.items.some(
      (row) =>
        !text(row.id, 100) ||
        !text(row.managerName, 100) ||
        !text(row.reason, 300) ||
        !text(row.fromStatus, 100) ||
        !text(row.toStatus, 100) ||
        !Number.isFinite(Date.parse(row.createdAt)),
    )
  )
    throw new ManagerApiError("Histórico inválido.");
  return result.items;
}
