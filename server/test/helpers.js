import {newDb} from 'pg-mem';
import {loadConfig} from '../src/config.js';
import {migrate} from '../src/db.js';
import {createApp} from '../src/app.js';

export const quietLog = {info() {}, warn() {}, error() {}};

export async function setup({env = {}, services = {}} = {}) {
  const {Pool} = newDb().adapters.createPg();
  const db = new Pool();
  await migrate(db, quietLog);
  const config = loadConfig({JWT_SECRET: 'test-secret', DEV_OTP: '123456', ADMIN_TOKEN: 'admin-test', DISABLE_SCHEDULER: 'true', ...env}, quietLog);
  const allServices = {verify: null, sms: null, voice: null, email: null, stripe: null, dvla: null, mot: null, ...services};
  const app = createApp({db, config, services: allServices, log: quietLog});

  const request = async (method, path, {body, token, headers = {}} = {}) => {
    const res = await app.request(path, {
      method,
      headers: {
        ...(body !== undefined ? {'content-type': 'application/json'} : {}),
        ...(token ? {authorization: `Bearer ${token}`} : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return {status: res.status, body: json, headers: res.headers};
  };

  const login = async (phone = '07700900123') => {
    const res = await request('POST', '/auth/verify', {body: {phone, code: '123456'}});
    if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.body)}`);
    return res.body.token;
  };

  return {db, config, app, request, login};
}
