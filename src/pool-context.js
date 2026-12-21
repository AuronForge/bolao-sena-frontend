export const currentPool = {
  id: "mega-virada-2026",
  name: "Mega da Virada 2026",
  deadline: "2026-12-28T15:00:00.000Z",
  pixKey: "11979830357",
  beneficiary: "José Eduardo Trindade e Marques",
  whatsapp: "5511979830357",
  status: "open",
  priceCents: 600,
  numbersPerGame: 6,
  shareRule: "equal_per_person",
};
export const PRICE_CENTS = 600,
  DEADLINE = Date.parse(currentPool.deadline),
  PIX_KEY = currentPool.pixKey,
  BENEFICIARY = currentPool.beneficiary,
  WHATSAPP = currentPool.whatsapp;
export const validPoolId = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(value);
export function validPool(pool) {
  return (
    pool &&
    validPoolId(pool.id) &&
    typeof pool.name === "string" &&
    pool.name.length >= 2 &&
    pool.name.length <= 100 &&
    Number.isFinite(Date.parse(pool.deadline)) &&
    typeof pool.pixKey === "string" &&
    pool.pixKey.length > 0 &&
    pool.pixKey.length <= 254 &&
    typeof pool.beneficiary === "string" &&
    pool.beneficiary.length >= 2 &&
    pool.beneficiary.length <= 100 &&
    /^\d{8,15}$/.test(pool.whatsapp) &&
    ["draft", "open", "closed"].includes(pool.status) &&
    pool.priceCents === 600 &&
    pool.numbersPerGame === 6 &&
    pool.shareRule === "equal_per_person"
  );
}
export function configurePool(pool) {
  if (!validPool(pool)) throw new Error("Os dados do bolão são inválidos.");
  Object.assign(currentPool, pool);
}
export function deadlineText(pool = currentPool) {
  const date = new Date(pool.deadline),
    options = { timeZone: "America/Sao_Paulo" };
  const day = new Intl.DateTimeFormat("pt-BR", {
    ...options,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  const hour = new Intl.DateTimeFormat("pt-BR", {
    ...options,
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(date)
    .replace(":00", "h");
  return `${day} às ${hour}`;
}
