export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Tela única de login do sistema (admin, síndico e colaboradores).
// Antes apontava para o portal OAuth da Manus, que não é usado na VPS.
export const getLoginUrl = () => "/login";
