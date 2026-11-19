import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

for (const path of ['/privacy', '/support']) {
  test(`${path} serves self-contained HTML`, async () => {
    const {app} = await setup({env: {SUPPORT_EMAIL: 'help@example.co.uk', COMPANY_NAME: 'Acme <Fleet>'}});
    const res = await app.request(path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const html = await res.text();
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /name="viewport"/);
    assert.match(html, /help@example\.co\.uk/);
    assert.match(html, /Acme &lt;Fleet&gt;/);
    assert.doesNotMatch(html, /<script|<link|src=/);
  });
}

test('privacy page uses defaults and covers deletion', async () => {
  const {app} = await setup();
  const html = await (await app.request('/privacy')).text();
  assert.match(html, /Censo Fleet Management/);
  assert.match(html, /support@censofleet\.co\.uk/);
  assert.match(html, /Delete account/);
  assert.match(html, /Last updated/);
});
