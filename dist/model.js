export const PRICE_CENTS = 600;
export const DEADLINE = Date.parse('2026-12-28T12:00:00-03:00');
export const PIX_KEY = '11979830357';
export const BENEFICIARY = 'José Eduardo Trindade e Marques';
export const WHATSAPP = '5511979830357';
export const formatMoney = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
export const formatNumber = n => String(n).padStart(2, '0');
export const isClosed = (now = Date.now()) => now >= DEADLINE;
export function validateGame(game) {
  return Array.isArray(game) && game.length === 6 && new Set(game).size === 6 && game.every(n => Number.isInteger(n) && n >= 1 && n <= 60);
}
export function normalizeName(value) { return String(value ?? '').trim().replace(/\s+/gu, ' '); }
export function validateParticipant({ name, games }) {
  if (normalizeName(name).length < 2) return 'Informe seu nome para identificar o comprovante.';
  if (normalizeName(name).length > 100) return 'Use um nome com até 100 caracteres.';
  if (!Array.isArray(games) || !games.length) return 'Adicione pelo menos um jogo antes de baixar o PDF.';
  if (!games.every(validateGame)) return 'Confira os jogos: cada um precisa ter 6 dezenas diferentes, entre 01 e 60.';
  return null;
}
export function receiptSnapshot(name, games) {
  return JSON.stringify({ name: normalizeName(name), games: games.map(g => [...g].sort((a, b) => a - b)) });
}
export function whatsappText(receipt) {
  return `Olá, José Eduardo! Quero participar do bolão da Mega da Virada 2026.\n\nNome: ${receipt.name}\nComprovante: ${receipt.id}\nJogos: ${receipt.games.length}\nTotal: ${formatMoney(receipt.games.length * PRICE_CENTS)}\n\nVou anexar o PDF dos jogos e o comprovante do Pix para conferência. Estou ciente de que a participação depende da confirmação do organizador e do envio dos jogos e do pagamento até 28/12/2026 às 12h (Brasília).`;
}
