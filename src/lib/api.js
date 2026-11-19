// Shared client for the Fleet server. Everything stays on the device when VITE_API_URL isn't set.
export const API = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
export const hasApi = Boolean(API);
const TOKEN_KEY = 'fleet-token';

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = token => { try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ } };

// Returns parsed JSON. Throws an Error carrying status and the server's error code/message.
export async function api(method, path, body) {
  const token = getToken();
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
      ...(token ? {Authorization: `Bearer ${token}`} : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(data.message || data.error || `Request failed (${response.status})`);
    Object.assign(error, {status: response.status, code: data.error, data});
    throw error;
  }
  return data;
}
