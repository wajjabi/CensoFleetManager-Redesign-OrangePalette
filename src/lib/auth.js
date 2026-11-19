// One-time-code auth. Talks to the API when VITE_API_URL is set; otherwise runs in prototype mode.
const API = import.meta.env.VITE_API_URL?.replace(/\/+$/, '');
const TOKEN_KEY = 'fleet-token';

export const PROTOTYPE_CODE = '123456';
export const prototypeAuth = !API;

async function post(path, body) {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return {response, data};
}

// Resolves when a code has been sent. Throws with a user-facing message on failure.
export async function sendCode(phone) {
  if (!API) return {ok: true};
  try {
    const {response, data} = await post('/auth/send-code', {phone});
    if (!response.ok || data.ok === false) throw new Error(data.error);
    return {ok: true};
  } catch (problem) {
    throw new Error(problem?.message || 'We couldn’t send a code. Try again.');
  }
}

// Resolves to {ok: true, token} or {ok: false, error}.
export async function verifyCode(phone, code) {
  if (!API) {
    await new Promise(resolve => setTimeout(resolve, 350));
    return code === PROTOTYPE_CODE ? {ok: true, token: null} : {ok: false, error: 'That code isn’t right. Try again.'};
  }
  try {
    const {response, data} = await post('/auth/verify', {phone, code});
    if (!response.ok || !data.ok) return {ok: false, error: data.error || 'That code isn’t right. Try again.'};
    try { localStorage.setItem(TOKEN_KEY, data.token); } catch { /* storage unavailable */ }
    return {ok: true, token: data.token};
  } catch {
    return {ok: false, error: 'We couldn’t check the code. Try again.'};
  }
}
