export function saveSession(code: string, playerId: string, name: string) {
  try { localStorage.setItem('rp_session', JSON.stringify({ code, playerId, name })); } catch {}
}
export function loadSession(): { code: string; playerId: string; name: string } | null {
  try { const s = localStorage.getItem('rp_session'); return s ? JSON.parse(s) : null; } catch { return null; }
}
export function clearSession() {
  try { localStorage.removeItem('rp_session'); } catch {}
}
