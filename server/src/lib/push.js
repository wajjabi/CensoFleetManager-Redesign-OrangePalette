import jwt from 'jsonwebtoken';

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

// Firebase Cloud Messaging (HTTP v1) with a service account. One sender covers Android and iOS (APNs through FCM).
// send() resolves {ok: true} or {ok: false, gone: true} when the token is no longer valid and should be deleted.
export function createPush(account, {fetchImpl = fetch} = {}) {
  let cached = {token: null, expires: 0};

  async function accessToken() {
    if (cached.token && Date.now() < cached.expires - 60_000) return cached.token;
    const now = Math.floor(Date.now() / 1000);
    const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
    const assertion = jwt.sign({iss: account.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 3600}, account.private_key, {algorithm: 'RS256'});
    const res = await fetchImpl(tokenUri, {
      method: 'POST',
      headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion}),
    });
    if (!res.ok) throw new Error(`FCM token request failed (${res.status})`);
    const data = await res.json();
    cached = {token: data.access_token, expires: Date.now() + (data.expires_in || 3600) * 1000};
    return cached.token;
  }

  return {
    async send(deviceToken, {title, body, data = {}}) {
      const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: 'POST',
        headers: {'content-type': 'application/json', authorization: `Bearer ${await accessToken()}`},
        body: JSON.stringify({
          message: {
            token: deviceToken,
            notification: {title, body},
            data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])),
            apns: {payload: {aps: {sound: 'default'}}},
          },
        }),
      });
      if (res.ok) return {ok: true};
      const detail = await res.json().catch(() => ({}));
      const code = detail?.error?.details?.find?.(item => item.errorCode)?.errorCode || detail?.error?.status;
      if (res.status === 404 || code === 'UNREGISTERED' || code === 'INVALID_ARGUMENT') return {ok: false, gone: true};
      throw new Error(`FCM send failed (${res.status} ${code || ''})`.trim());
    },
  };
}

// Apple Push Notification service, for iOS device tokens straight from the app (no Firebase on iOS).
// key: the .p8 auth key text; keyId, teamId from the Apple developer account; topic: the app's bundle id.
export function createApns({key, keyId, teamId, topic, production = true}, {connect} = {}) {
  let cached = {token: null, made: 0};
  const host = production ? 'https://api.push.apple.com' : 'https://api.sandbox.push.apple.com';
  const providerToken = () => {
    // Apple wants a fresh token at most once every 20 minutes and accepts it for an hour.
    if (cached.token && Date.now() - cached.made < 40 * 60 * 1000) return cached.token;
    cached = {token: jwt.sign({iss: teamId, iat: Math.floor(Date.now() / 1000)}, key, {algorithm: 'ES256', header: {alg: 'ES256', kid: keyId}}), made: Date.now()};
    return cached.token;
  };
  const open = connect || (async () => (await import('node:http2')).connect(host));
  let session = null;

  async function request(path, headers, body) {
    if (!session || session.closed || session.destroyed) {
      session = await open();
      session.on('error', () => { session = null; });
      session.unref?.();
    }
    return new Promise((resolve, reject) => {
      const req = session.request({':method': 'POST', ':path': path, ...headers});
      let status = 0;
      let data = '';
      req.on('response', h => { status = h[':status']; });
      req.on('data', chunk => { data += chunk; });
      req.on('end', () => resolve({status, data}));
      req.on('error', reject);
      req.end(body);
    });
  }

  return {
    async send(deviceToken, {title, body, data = {}}) {
      const payload = JSON.stringify({aps: {alert: {title, body}, sound: 'default'}, ...data});
      const res = await request(`/3/device/${deviceToken}`, {
        authorization: `bearer ${providerToken()}`, 'apns-topic': topic, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json',
      }, payload);
      if (res.status === 200) return {ok: true};
      const reason = (() => { try { return JSON.parse(res.data).reason; } catch { return ''; } })();
      if (res.status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered') return {ok: false, gone: true};
      throw new Error(`APNs send failed (${res.status} ${reason})`.trim());
    },
  };
}

// One sender that routes each device to FCM (Android, web) or APNs (iOS).
export function createPushRouter({fcm, apns}) {
  if (!fcm && !apns) return null;
  return {
    send(deviceToken, message, platform = 'android') {
      const sender = platform === 'ios' ? apns || fcm : fcm;
      if (!sender) return Promise.resolve({ok: false, gone: false, skipped: true});
      return sender.send(deviceToken, message);
    },
  };
}
