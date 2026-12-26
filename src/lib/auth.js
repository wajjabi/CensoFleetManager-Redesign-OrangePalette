// One-time-code auth. Talks to the API when VITE_API_URL is set; otherwise runs in prototype mode.
import {API, setToken} from '@/lib/api';

export const PROTOTYPE_CODE = '123456';
// How people sign in: 'email' (default, codes sent free with Resend) or 'phone' (SMS codes with Twilio).
export const LOGIN = import.meta.env.VITE_LOGIN === 'phone' ? 'phone' : 'email';
const routes = LOGIN === 'phone'
  ? {send: '/auth/send-code', verify: '/auth/verify', field: 'phone'}
  : {send: '/auth/email/send-code', verify: '/auth/email/verify', field: 'email'};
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

const OFFLINE = 'Check your connection and try again.';

// Turns a server reply into text for the person, never an internal error code.
function messageFor(response, data, fallback) {
  if (response.status === 429) return data.message || 'Too many attempts. Wait a few minutes and try again.';
  if (data.error === 'invalid_input') return data.issues?.[0]?.message || fallback;
  if (response.status === 401) return data.message || 'That code is wrong or has expired.';
  return fallback;
}

// Resolves when a code has been sent. Throws with a user-facing message on failure.
export async function sendCode(id) {
  if (!API) return {ok: true};
  let reply;
  try {
    reply = await post(routes.send, {[routes.field]: id});
  } catch {
    throw new Error(OFFLINE);
  }
  const {response, data} = reply;
  if (!response.ok || data.ok === false) throw new Error(messageFor(response, data, 'We couldn’t send a code right now. Try again shortly.'));
  return {ok: true};
}

// Resolves to {ok: true, token} or {ok: false, error}.
export async function verifyCode(id, code) {
  if (!API) {
    await new Promise(resolve => setTimeout(resolve, 350));
    return code === PROTOTYPE_CODE ? {ok: true, token: null} : {ok: false, error: 'That code isn’t right. Try again.'};
  }
  let reply;
  try {
    reply = await post(routes.verify, {[routes.field]: id, code});
  } catch {
    return {ok: false, error: OFFLINE};
  }
  const {response, data} = reply;
  if (!response.ok || !data.ok) return {ok: false, error: messageFor(response, data, 'We couldn’t check the code. Try again.')};
  setToken(data.token);
  return {ok: true, token: data.token};
}
