import { currentPool, PRICE_CENTS, deadlineText } from "./pool-context.js";
export {
  PRICE_CENTS,
  DEADLINE,
  PIX_KEY,
  BENEFICIARY,
  WHATSAPP,
} from "./pool-context.js";
export const formatMoney = (cents) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    cents / 100,
  );
export const formatNumber = (n) => String(n).padStart(2, "0");
export const isClosed = (now = Date.now()) =>
  currentPool.status !== "open" || now >= Date.parse(currentPool.deadline);
export function validateGame(game) {
  return (
    Array.isArray(game) &&
    game.length === 6 &&
    new Set(game).size === 6 &&
    game.every((n) => Number.isInteger(n) && n >= 1 && n <= 60)
  );
}
export function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/gu, " ");
}
export function normalizePhone(value) {
  const phone = String(value ?? "").trim();
  if (!/^[+\d\s().-]+$/.test(phone)) return "";
  let digits = phone.replace(/\D/g, "");
  if (phone.startsWith("+") && !phone.startsWith("+55"))
    return /^[1-9]\d{7,14}$/.test(digits) ? "+" + digits : "";
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13))
    digits = digits.slice(2);
  return /^[1-9]\d{9,10}$/.test(digits) && !/^(\d)\1+$/.test(digits)
    ? "+55" + digits
    : "";
}
export function formatPhone(value) {
  const phone = normalizePhone(value);
  if (phone.startsWith("+55")) {
    const digits = phone.slice(3);
    return `(${digits.slice(0, 2)}) ${digits.slice(2, -4)}-${digits.slice(-4)}`;
  }
  return phone;
}
export function validateParticipant({ name, phone, games }) {
  if (normalizeName(name).length < 2)
    return "Informe seu nome para identificar o comprovante.";
  if (normalizeName(name).length > 100)
    return "Use um nome com até 100 caracteres.";
  if (!normalizePhone(phone))
    return "Informe um celular ou telefone válido com DDD.";
  if (!Array.isArray(games) || !games.length)
    return "Adicione pelo menos um jogo antes de baixar o PDF.";
  if (!games.every(validateGame))
    return "Confira os jogos: cada um precisa ter 6 dezenas diferentes, entre 01 e 60.";
  return null;
}
export function receiptSnapshot(name, games, phone) {
  return JSON.stringify({
    name: normalizeName(name),
    phone: normalizePhone(phone),
    games: games.map((g) => [...g].sort((a, b) => a - b)),
  });
}
export function whatsappText(receipt) {
  return `Olá! Quero participar do bolão ${currentPool.name}.\n\nNome: ${receipt.name}\nContato: ${formatPhone(receipt.phone)}\nComprovante: ${receipt.id}\nJogos: ${receipt.games.length}\nTotal: ${formatMoney(receipt.games.length * PRICE_CENTS)}\n\nVou anexar o PDF dos jogos e o comprovante do Pix para conferência. Estou ciente de que a participação depende da confirmação do organizador e do envio dos jogos e do pagamento até ${deadlineText()} (Brasília).`;
}
