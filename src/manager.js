import { deadlineText } from "./pool-context.js";
import {
  loginManager,
  listManagerParticipations,
  logoutManager,
  listManagerPools,
  saveManagerPool,
  changeManagerPoolState,
  changeManagerParticipation,
  getManagerHistory,
} from "./manager-api.js";
import { API_BASE_URL } from "./config.js";
import { formatMoney, formatNumber, formatPhone } from "./model.js";

const $ = (id) => document.getElementById(id);
let token = null,
  expiresAt = 0,
  sessionTimer,
  retryTimer,
  retryUntil = 0;
let epoch = 0,
  activeRequest,
  loginBusy = false,
  listBusy = false;
let selectedPool = null,
  poolsPage = 1,
  poolsTotalPages = 0,
  navigation = 0,
  poolBusy = false,
  editingPool = null,
  creationKey = null,
  detailRecord = null;
let page = 1,
  pageSize = 10,
  totalPages = 0,
  records = [];
const date = (value) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
const statusLabel = (value) => {
  const labels = {
    pending_payment: "Aguardando conferência",
    confirmed: "Confirmada",
    cancelled: "Cancelada",
  };
  return Object.hasOwn(labels, value) ? labels[value] : "Status: " + value;
};
function message(id, value) {
  $(id).textContent = value;
  $(id).hidden = !value;
}
function resetDetail() {
  detailRecord = null;
  $("detail-reason").value = "";
  $("detail-ack").checked = false;
  $("detail-management").hidden = true;
  message("detail-action-message", "");
  $("detail-history-message").textContent = "";
  $("detail-history-list").replaceChildren();
  if ($("manager-detail").open) $("manager-detail").close();
  $("detail-games").replaceChildren();
  for (const id of [
    "detail-title",
    "detail-id",
    "detail-phone",
    "detail-date",
    "detail-amount",
    "detail-status",
  ])
    $(id).textContent = "";
}
function clearRecords() {
  records = [];
  totalPages = 0;
  resetDetail();
  $("manager-records-body").replaceChildren();
  $("manager-records-body").removeAttribute("aria-busy");
  for (const id of ["stats-records", "stats-games", "stats-amount"])
    $(id).textContent = "—";
  for (const id of [
    "records-table-wrap",
    "records-empty",
    "records-error",
    "records-loading",
  ])
    $(id).hidden = true;
  $("records-status").textContent = "";
  $("manager-page-label").textContent = "Sem páginas";
  $("manager-prev").disabled = true;
  $("manager-next").disabled = true;
}
function showLogin(notice = "") {
  epoch++;
  activeRequest?.abort();
  activeRequest = null;
  token = null;
  expiresAt = 0;
  clearTimeout(sessionTimer);
  loginBusy = false;
  listBusy = false;
  poolBusy = false;
  navigation++;
  selectedPool = null;
  editingPool = null;
  creationKey = null;
  clearRecords();
  $("manager-pools").hidden = true;
  $("pools-list").replaceChildren();
  $("pool-summary").replaceChildren();
  if ($("pool-dialog").open) $("pool-dialog").close();
  $("pool-form").reset();
  $("pool-form").inert = false;
  $("pool-form").removeAttribute("aria-busy");
  $("pool-save").disabled = false;
  $("detail-confirm").disabled = false;
  $("detail-cancel").disabled = false;
  $("detail-close").disabled = false;
  $("detail-management").inert = false;
  $("manager-name").textContent = "";
  $("manager-session-time").textContent = "";
  $("dashboard-title").textContent = "Registros do bolão";
  message("pool-action-message", "");
  message("pools-message", "");
  $("pools-error-text").textContent = "";
  $("manager-dashboard").hidden = true;
  $("manager-login").hidden = false;
  $("manager-logout").hidden = true;
  $("manager-password").value = "";
  $("manager-password").type = "password";
  $("toggle-password").textContent = "Mostrar";
  $("toggle-password").setAttribute("aria-pressed", "false");
  $("toggle-password").setAttribute("aria-label", "Mostrar senha");
  $("manager-email").disabled = false;
  $("manager-password").disabled = false;
  $("manager-login-form").removeAttribute("aria-busy");
  message("login-error", "");
  message("login-message", notice);
  updateRetry();
  $("login-title").focus();
}
function updateRetry() {
  const seconds = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000));
  $("manager-enter").disabled = loginBusy || seconds > 0;
  $("manager-enter").textContent = loginBusy ? "Entrando…" : "Entrar";
  message(
    "login-wait",
    seconds
      ? `Aguarde ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s para tentar novamente.`
      : "",
  );
  clearTimeout(retryTimer);
  if (seconds) retryTimer = setTimeout(updateRetry, 1000);
}
function sessionActive() {
  if (!token) return false;
  if (Date.now() >= expiresAt) {
    showLogin("Sua sessão expirou. Entre novamente para continuar.");
    return false;
  }
  return true;
}
function appendText(parent, tag, className, value) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = value;
  parent.append(el);
  return el;
}
function cell(row, label) {
  const el = document.createElement("td");
  el.setAttribute("role", "cell");
  if (label) appendText(el, "span", "mobile-label", label);
  row.append(el);
  return el;
}
function showDetail(item) {
  if (!sessionActive()) return;
  $("detail-title").textContent = item.name;
  $("detail-id").textContent = item.id;
  $("detail-phone").textContent = formatPhone(item.phone) || item.phone;
  $("detail-date").textContent = date(item.createdAt);
  $("detail-amount").textContent = formatMoney(item.totalCents);
  $("detail-status").textContent = statusLabel(item.status);
  $("detail-games").replaceChildren();
  item.games.forEach((game, i) => {
    const li = document.createElement("li");
    appendText(li, "span", "detail-game-label", "Jogo " + (i + 1));
    const balls = document.createElement("div");
    balls.className = "detail-balls";
    [...game]
      .sort((a, b) => a - b)
      .forEach((number) => appendText(balls, "span", "", formatNumber(number)));
    li.append(balls);
    $("detail-games").append(li);
  });
  detailRecord = item;
  $("detail-management").hidden = item.status === "cancelled";
  $("detail-confirm").hidden = item.status !== "pending_payment";
  $("detail-cancel").hidden = item.status === "cancelled";
  $("detail-reason").value = "";
  $("detail-ack").checked = false;
  message("detail-action-message", "");
  $("detail-history-list").replaceChildren();
  $("detail-history-message").textContent = "";
  $("manager-detail").showModal();
  $("detail-close").focus();
}
function render(result) {
  records = result.items;
  totalPages = result.pagination.totalPages;
  $("stats-records").textContent =
    result.pagination.totalItems.toLocaleString("pt-BR");
  $("stats-games").textContent = records
    .reduce((sum, row) => sum + row.gameCount, 0)
    .toLocaleString("pt-BR");
  $("stats-amount").textContent = formatMoney(
    records.reduce((sum, row) => sum + row.totalCents, 0),
  );
  $("records-empty").hidden = records.length > 0;
  $("records-table-wrap").hidden = records.length === 0;
  $("records-status").textContent = records.length
    ? `Exibindo ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + records.length} de ${result.pagination.totalItems} comprovantes.`
    : "Nenhum comprovante nesta página.";
  $("manager-page-label").textContent = totalPages
    ? `Página ${page} de ${totalPages}`
    : "Sem páginas";
  for (const item of records) {
    const row = document.createElement("tr");
    row.setAttribute("role", "row");
    const identity = cell(row, "Participante");
    appendText(identity, "strong", "record-name", item.name);
    appendText(
      identity,
      "span",
      "record-phone",
      formatPhone(item.phone) || item.phone,
    );
    const registration = cell(row, "Registro · Brasília");
    appendText(registration, "span", "record-date", date(item.createdAt));
    appendText(registration, "span", "record-id", item.id);
    appendText(
      cell(row, "Jogos"),
      "span",
      "record-count",
      String(item.gameCount),
    );
    appendText(
      cell(row, "Valor"),
      "span",
      "record-value",
      formatMoney(item.totalCents),
    );
    appendText(
      cell(row, "Situação"),
      "span",
      "record-status" +
        (item.status === "confirmed"
          ? " confirmed"
          : item.status === "pending_payment"
            ? ""
            : " other"),
      statusLabel(item.status),
    );
    const button = appendText(
      cell(row),
      "button",
      "record-details",
      "Ver jogos",
    );
    button.type = "button";
    button.setAttribute("aria-label", "Ver jogos de " + item.name);
    button.addEventListener("click", () => showDetail(item));
    $("manager-records-body").append(row);
  }
}
function updateListControls() {
  $("manager-refresh").disabled = listBusy;
  $("manager-page-size").disabled = listBusy;
  $("manager-prev").disabled = listBusy || page <= 1;
  $("manager-next").disabled = listBusy || page >= totalPages;
}
async function loadPage() {
  if (!sessionActive() || !selectedPool || listBusy) return;
  const version = epoch,
    view = navigation,
    currentToken = token;
  activeRequest?.abort();
  activeRequest = new AbortController();
  listBusy = true;
  clearRecords();
  $("manager-records-body").setAttribute("aria-busy", "true");
  $("records-loading").hidden = false;
  updateListControls();
  try {
    const result = await listManagerParticipations(
      API_BASE_URL,
      currentToken,
      page,
      pageSize,
      activeRequest.signal,
      fetch,
      selectedPool.id,
    );
    if (version !== epoch || view !== navigation || !sessionActive()) return;
    if (
      !result.items.length &&
      result.pagination.totalPages &&
      page > result.pagination.totalPages
    ) {
      page = result.pagination.totalPages;
      listBusy = false;
      await loadPage();
      return;
    }
    render(result);
  } catch (error) {
    if (version !== epoch || view !== navigation || !token) return;
    if (error.status === 401) {
      showLogin("Sua sessão expirou ou foi encerrada. Entre novamente.");
      return;
    }
    $("records-error-message").textContent =
      error.message || "Tente novamente em alguns instantes.";
    $("records-error").hidden = false;
    $("records-status").textContent = "Os registros não foram carregados.";
  } finally {
    if (version === epoch && view === navigation) {
      listBusy = false;
      $("records-loading").hidden = true;
      $("manager-records-body").removeAttribute("aria-busy");
      updateListControls();
    }
  }
}
$("manager-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (
    loginBusy ||
    Date.now() < retryUntil ||
    !$("manager-login-form").reportValidity()
  )
    return;
  const version = ++epoch;
  activeRequest?.abort();
  activeRequest = new AbortController();
  loginBusy = true;
  message("login-error", "");
  message("login-message", "");
  $("manager-email").disabled = true;
  $("manager-password").disabled = true;
  $("manager-login-form").setAttribute("aria-busy", "true");
  updateRetry();
  const pending = loginManager(
    API_BASE_URL,
    $("manager-email").value,
    $("manager-password").value,
    activeRequest.signal,
  );
  $("manager-password").value = "";
  try {
    const result = await pending;
    if (version !== epoch) return;
    token = result.accessToken;
    expiresAt = Date.now() + result.expiresIn * 1000;
    retryUntil = 0;
    clearTimeout(retryTimer);
    $("manager-name").textContent = result.manager.name;
    $("manager-session-time").textContent =
      "Sessão até " +
      new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(expiresAt)) +
      " · Brasília";
    $("manager-login").hidden = true;
    $("manager-dashboard").hidden = true;
    $("manager-pools").hidden = false;
    $("manager-logout").hidden = false;
    poolsPage = 1;
    page = 1;
    pageSize = 10;
    $("manager-page-size").value = "10";
    $("pools-title").focus();
    sessionTimer = setTimeout(
      () => showLogin("Sua sessão expirou. Entre novamente para continuar."),
      result.expiresIn * 1000,
    );
    await loadPools();
  } catch (error) {
    if (version !== epoch) return;
    if (error.status === 429) retryUntil = Date.now() + error.retryAfter * 1000;
    message(
      "login-error",
      error.status === 401
        ? "E-mail ou senha inválidos. Confira seus dados."
        : error.message || "Não foi possível entrar. Tente novamente.",
    );
  } finally {
    if (version === epoch) {
      loginBusy = false;
      $("manager-email").disabled = false;
      $("manager-password").disabled = false;
      $("manager-login-form").removeAttribute("aria-busy");
      updateRetry();
    }
  }
});
$("toggle-password").addEventListener("click", () => {
  const visible = $("manager-password").type === "password";
  $("manager-password").type = visible ? "text" : "password";
  $("toggle-password").textContent = visible ? "Ocultar" : "Mostrar";
  $("toggle-password").setAttribute(
    "aria-label",
    visible ? "Ocultar senha" : "Mostrar senha",
  );
  $("toggle-password").setAttribute("aria-pressed", String(visible));
});
$("manager-logout").addEventListener("click", async () => {
  if (!token) return;
  const previous = token;
  showLogin("Encerrando sua sessão…");
  const version = epoch;
  try {
    await logoutManager(API_BASE_URL, previous);
    if (version === epoch) message("login-message", "Você saiu da conta.");
  } catch {
    if (version === epoch)
      message(
        "login-message",
        "Você saiu deste navegador. A sessão no servidor não pôde ser encerrada e expirará automaticamente.",
      );
  }
});
$("manager-refresh").addEventListener("click", loadPage);
$("manager-retry").addEventListener("click", loadPage);
$("manager-prev").addEventListener("click", () => {
  if (page > 1 && !listBusy) {
    page--;
    void loadPage();
  }
});
$("manager-next").addEventListener("click", () => {
  if (page < totalPages && !listBusy) {
    page++;
    void loadPage();
  }
});
$("manager-page-size").addEventListener("change", () => {
  const size = Number($("manager-page-size").value);
  if ([10, 25, 50, 100].includes(size)) {
    pageSize = size;
    page = 1;
    void loadPage();
  }
});
$("detail-close").addEventListener("click", () => {
  if (!poolBusy) resetDetail();
});
$("manager-detail").addEventListener("cancel", (event) => {
  if (poolBusy) event.preventDefault();
});
$("manager-detail").addEventListener("click", (event) => {
  if (poolBusy) return;
  if (event.target === $("manager-detail")) {
    const r = event.target.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      event.target.close();
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    if (token) sessionActive();
    updateRetry();
  }
});
window.addEventListener("pageshow", () => {
  if (token) sessionActive();
});
clearRecords();
updateRetry();

const poolStatus = (pool) =>
  pool.status === "draft"
    ? "Rascunho"
    : pool.status === "closed" || Date.now() >= Date.parse(pool.deadline)
      ? "Encerrado"
      : "Aberto";
function apiFailure(error, target) {
  if (error.status === 401) {
    showLogin("Sua sessão expirou ou foi encerrada. Entre novamente.");
    return;
  }
  message(
    target,
    error.message || "Não foi possível concluir. Tente novamente.",
  );
}
async function loadPools() {
  if (!sessionActive()) return;
  navigation++;
  const view = navigation,
    version = epoch;
  activeRequest?.abort();
  activeRequest = new AbortController();
  listBusy = false;
  selectedPool = null;
  clearRecords();
  $("manager-dashboard").hidden = true;
  $("manager-pools").hidden = false;
  $("pools-list").replaceChildren();
  $("pools-loading").hidden = false;
  $("pools-error").hidden = true;
  $("pools-empty").hidden = true;
  $("pools-prev").disabled = true;
  $("pools-next").disabled = true;
  $("pools-pagination").textContent = "";
  try {
    const result = await listManagerPools(
      API_BASE_URL,
      token,
      poolsPage,
      activeRequest.signal,
    );
    if (version !== epoch || view !== navigation || !sessionActive()) return;
    poolsTotalPages = result.pagination.totalPages;
    if (
      !result.items.length &&
      poolsTotalPages &&
      poolsPage > poolsTotalPages
    ) {
      poolsPage = poolsTotalPages;
      await loadPools();
      return;
    }
    $("pools-empty").hidden = result.items.length > 0;
    $("pools-pagination").textContent = poolsTotalPages
      ? `Página ${poolsPage} de ${poolsTotalPages}`
      : "Nenhum bolão";
    $("pools-prev").disabled = poolsPage <= 1;
    $("pools-next").disabled = poolsPage >= poolsTotalPages;
    for (const pool of result.items) {
      const card = document.createElement("article");
      card.className = "pool-card";
      appendText(
        card,
        "span",
        "record-status" + (pool.status === "open" ? " confirmed" : " other"),
        poolStatus(pool),
      );
      appendText(card, "h2", "", pool.name);
      appendText(card, "p", "", "Prazo: " + deadlineText(pool) + " · Brasília");
      appendText(
        card,
        "p",
        "",
        "6 dezenas · R$ 6,00 por jogo · Partilha igual por pessoa",
      );
      const button = appendText(
        card,
        "button",
        "manager-secondary",
        "Gerir bolão",
      );
      button.type = "button";
      button.addEventListener("click", () => openPool(pool));
      $("pools-list").append(card);
    }
  } catch (error) {
    if (version !== epoch || view !== navigation || !token) return;
    apiFailure(error, "pools-error-text");
    $("pools-error").hidden = false;
  } finally {
    if (version === epoch && view === navigation)
      $("pools-loading").hidden = true;
  }
}
function openPool(pool) {
  if (!sessionActive()) return;
  navigation++;
  activeRequest?.abort();
  listBusy = false;
  selectedPool = pool;
  $("manager-pools").hidden = true;
  $("manager-dashboard").hidden = false;
  $("dashboard-title").textContent = pool.name;
  $("dashboard-title").focus();
  $("pool-summary").replaceChildren();
  appendText(
    $("pool-summary"),
    "strong",
    "",
    poolStatus(pool) + " · Até " + deadlineText(pool) + " (Brasília)",
  );
  appendText(
    $("pool-summary"),
    "p",
    "",
    "Pix: " +
      pool.pixKey +
      " · " +
      pool.beneficiary +
      " · WhatsApp: +" +
      pool.whatsapp,
  );
  appendText(
    $("pool-summary"),
    "p",
    "",
    "6 dezenas por jogo · R$ 6,00 · Prêmio dividido igualmente entre as pessoas confirmadas.",
  );
  if (pool.status !== "draft") {
    const link = appendText($("pool-summary"), "a", "", poolLink(pool));
    link.href = poolLink(pool);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  $("pool-edit").hidden = pool.status !== "draft";
  $("pool-open").hidden = pool.status !== "draft";
  $("pool-close").hidden = pool.status !== "open";
  $("pool-copy").hidden = pool.status === "draft";
  for (const id of ["pool-edit", "pool-open", "pool-close", "pool-copy"])
    $(id).disabled = false;
  message("pool-action-message", "");
  page = 1;
  pageSize = Number($("manager-page-size").value);
  void loadPage();
}
function poolLink(pool) {
  const url = new URL("/", window.location.origin);
  url.searchParams.set("bolao", pool.id);
  return url.href;
}
function openPoolForm(pool = null) {
  if (!sessionActive() || poolBusy) return;
  editingPool = pool;
  creationKey = pool ? null : crypto.randomUUID();
  $("pool-form").reset();
  message("pool-form-error", "");
  $("pool-form-title").textContent = pool ? "Editar rascunho" : "Criar bolão";
  if (pool) {
    $("pool-name").value = pool.name;
    $("pool-pix").value = pool.pixKey;
    $("pool-beneficiary").value = pool.beneficiary;
    $("pool-whatsapp").value = "+" + pool.whatsapp;
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(pool.deadline));
    const part = (type) => parts.find((item) => item.type === type).value;
    $("pool-deadline").value =
      `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
  }
  $("pool-save").disabled = false;
  $("pool-form").removeAttribute("aria-busy");
  $("pool-dialog").showModal();
  $("pool-name").focus();
}
$("pool-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!sessionActive() || poolBusy || !$("pool-form").reportValidity()) return;
  let deadline;
  try {
    deadline = new Date($("pool-deadline").value + ":00-03:00").toISOString();
  } catch {
    message(
      "pool-form-error",
      "Informe um prazo válido, no horário de Brasília.",
    );
    return;
  }
  const data = {
    name: $("pool-name").value,
    deadline,
    pixKey: $("pool-pix").value,
    beneficiary: $("pool-beneficiary").value,
    whatsapp: $("pool-whatsapp").value,
    ...(editingPool ? { version: editingPool.version } : { creationKey }),
  };
  const version = epoch,
    edited = editingPool;
  poolBusy = true;
  $("pool-save").disabled = true;
  $("pool-form").setAttribute("aria-busy", "true");
  $("pool-form").inert = true;
  message("pool-form-error", "");
  try {
    const pool = await saveManagerPool(API_BASE_URL, token, data, edited?.id);
    if (version !== epoch || !sessionActive()) return;
    $("pool-dialog").close();
    openPool(pool);
    message(
      "pool-action-message",
      "Rascunho salvo. Confira os dados e abra o bolão para liberar o link de participação.",
    );
  } catch (error) {
    if (version === epoch) apiFailure(error, "pool-form-error");
  } finally {
    if (version === epoch) {
      poolBusy = false;
      $("pool-save").disabled = false;
      $("pool-form").removeAttribute("aria-busy");
      $("pool-form").inert = false;
    }
  }
});
async function transitionPool(status) {
  if (!sessionActive() || poolBusy || !selectedPool) return;
  const pool = selectedPool,
    version = epoch,
    view = navigation;
  const prompt =
    status === "open"
      ? "Abrir este bolão? Nome, prazo, Pix e WhatsApp ficarão bloqueados para preservar os comprovantes. Confira os dados antes de continuar."
      : "Encerrar este bolão agora? Novos jogos serão bloqueados e o encerramento será definitivo. Os registros continuarão disponíveis para conferência.";
  if (!window.confirm(prompt)) return;
  poolBusy = true;
  $("pool-open").disabled = true;
  $("pool-close").disabled = true;
  try {
    const updated = await changeManagerPoolState(
      API_BASE_URL,
      token,
      pool.id,
      pool.version,
      status,
    );
    if (version === epoch && view === navigation && sessionActive()) {
      openPool(updated);
      message(
        "pool-action-message",
        status === "open"
          ? "Bolão aberto. Compartilhe o link de participação."
          : "Bolão encerrado. A conferência dos registros continua disponível.",
      );
    }
  } catch (error) {
    if (version === epoch && view === navigation)
      apiFailure(error, "pool-action-message");
  } finally {
    if (version === epoch) {
      poolBusy = false;
      $("pool-open").disabled = false;
      $("pool-close").disabled = false;
    }
  }
}
async function updateParticipation(status) {
  if (!sessionActive() || poolBusy || !detailRecord || !selectedPool) return;
  const reason = $("detail-reason").value.trim();
  if (reason.length < 3 || reason.length > 300) {
    message(
      "detail-action-message",
      "Informe uma observação de 3 a 300 caracteres.",
    );
    $("detail-reason").focus();
    return;
  }
  if (status === "confirmed" && !$("detail-ack").checked) {
    message(
      "detail-action-message",
      "Confirme que conferiu os jogos e o recebimento do Pix no seu banco.",
    );
    $("detail-ack").focus();
    return;
  }
  if (
    status === "cancelled" &&
    !window.confirm(
      "Cancelar esta participação definitivamente? O registro e o histórico serão preservados.",
    )
  )
    return;
  const item = detailRecord,
    pool = selectedPool,
    version = epoch,
    view = navigation;
  poolBusy = true;
  $("detail-confirm").disabled = true;
  $("detail-cancel").disabled = true;
  $("detail-close").disabled = true;
  $("detail-management").inert = true;
  try {
    await changeManagerParticipation(
      API_BASE_URL,
      token,
      pool.id,
      item,
      status,
      reason,
    );
    if (version !== epoch || view !== navigation || !sessionActive()) return;
    resetDetail();
    await loadPage();
    if (version !== epoch || view !== navigation || !sessionActive()) return;
    message(
      "pool-action-message",
      status === "confirmed"
        ? "Pagamento conferido e participação confirmada."
        : "Participação cancelada. O registro e o histórico foram preservados.",
    );
  } catch (error) {
    if (version === epoch && view === navigation)
      apiFailure(error, "detail-action-message");
  } finally {
    if (version === epoch) {
      poolBusy = false;
      $("detail-confirm").disabled = false;
      $("detail-cancel").disabled = false;
      $("detail-close").disabled = false;
      $("detail-management").inert = false;
    }
  }
}
$("detail-history-load").addEventListener("click", async () => {
  if (!sessionActive() || !detailRecord || !selectedPool) return;
  const item = detailRecord,
    pool = selectedPool,
    version = epoch;
  $("detail-history-list").replaceChildren();
  $("detail-history-message").textContent = "Carregando histórico…";
  try {
    const rows = await getManagerHistory(API_BASE_URL, token, pool.id, item.id);
    if (version !== epoch || detailRecord !== item || !sessionActive()) return;
    $("detail-history-message").textContent = rows.length
      ? ""
      : "Nenhuma alteração de situação registrada.";
    for (const row of rows)
      appendText(
        $("detail-history-list"),
        "li",
        "",
        `${date(row.createdAt)} · ${row.managerName}: ${statusLabel(row.fromStatus)} → ${statusLabel(row.toStatus)}. ${row.reason}`,
      );
  } catch (error) {
    if (version === epoch && detailRecord === item)
      apiFailure(error, "detail-history-message");
  }
});
$("pool-new").addEventListener("click", () => openPoolForm());
$("pool-edit").addEventListener("click", () => openPoolForm(selectedPool));
$("pool-dialog-close").addEventListener("click", () => {
  if (!poolBusy) $("pool-dialog").close();
});
$("pool-dialog").addEventListener("cancel", (event) => {
  if (poolBusy) event.preventDefault();
});
$("pool-open").addEventListener("click", () => transitionPool("open"));
$("pool-close").addEventListener("click", () => transitionPool("closed"));
$("pool-copy").addEventListener("click", async () => {
  if (!sessionActive() || !selectedPool) return;
  try {
    await navigator.clipboard.writeText(poolLink(selectedPool));
    message("pool-action-message", "Link copiado. Envie aos participantes.");
  } catch {
    message(
      "pool-action-message",
      "Copie o link de participação exibido acima.",
    );
  }
});
$("pools-back").addEventListener("click", loadPools);
$("pools-retry").addEventListener("click", loadPools);
$("pools-prev").addEventListener("click", () => {
  if (poolsPage > 1) {
    poolsPage--;
    void loadPools();
  }
});
$("pools-next").addEventListener("click", () => {
  if (poolsPage < poolsTotalPages) {
    poolsPage++;
    void loadPools();
  }
});
$("detail-confirm").addEventListener("click", () =>
  updateParticipation("confirmed"),
);
$("detail-cancel").addEventListener("click", () =>
  updateParticipation("cancelled"),
);
