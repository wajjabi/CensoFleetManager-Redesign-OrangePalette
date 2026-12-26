// Censo Fleet staff console. Talks to the /admin API with the ADMIN_TOKEN, kept in this tab only.
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[<>&'"]/g, ch => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;'})[ch]);
const money = n => (n === null || n === undefined ? '' : new Intl.NumberFormat('en-GB', {style: 'currency', currency: 'GBP'}).format(n));
const when = iso => (iso ? new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}).format(new Date(iso)) : '');
const who = row => esc(row.email || row.phone || 'deleted account');

let token = sessionStorage.getItem('fleet-admin') || '';
let garages = [];

async function api(method, path, body) {
  const res = await fetch(`/admin${path}`, {
    method,
    headers: {authorization: `Bearer ${token}`, ...(body ? {'content-type': 'application/json'} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { signOut(); throw new Error('Signed out'); }
  if (!res.ok || data.ok === false) throw new Error(data.message || data.issues?.[0]?.message || data.error || `Error ${res.status}`);
  return data;
}

function toast(text, bad) {
  const el = $('#toast');
  el.textContent = text;
  el.className = bad ? 'show bad' : 'show';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.className = ''; }, 3500);
}

function signOut() {
  token = '';
  sessionStorage.removeItem('fleet-admin');
  $('#app').hidden = true;
  $('#login').hidden = false;
}

const select = (name, options, value) => `<select name="${name}">${options.map(o => `<option value="${esc(o)}"${o === value ? ' selected' : ''}>${esc(o.replace(/_/g, ' '))}</option>`).join('')}</select>`;

const views = {
  async overview() {
    const {summary: s} = await api('GET', '/summary');
    const tile = (label, n, tab) => `<button class="tile" data-go="${tab}"><b>${n}</b><span>${label}</span></button>`;
    return `<div class="tiles">
      ${tile('Payments to pay out', s.paymentsToFulfil, 'payments')}
      ${tile('Open bookings', s.openBookings, 'bookings')}
      ${tile('Open perk requests', s.openPerks, 'perks')}
      ${tile('New feedback', s.newFeedback, 'feedback')}
      ${tile('Active garages', s.garages, 'garages')}
      ${tile('Customers', s.users, 'users')}
      ${tile('On a paid plan', s.paidPlans, 'users')}
    </div>`;
  },

  async payments() {
    const {payments} = await api('GET', '/payments?status=succeeded');
    if (!payments.length) return '<p class="empty">No paid tickets yet.</p>';
    return `<p class="hint">Pay the council or operator by hand, then mark it paid out here. The customer sees it as paid.</p>
    <table><tr><th>When</th><th>Customer</th><th>Reference</th><th>What</th><th>Fine</th><th>Fee</th><th></th></tr>
    ${payments.map(p => `<tr><td>${when(p.createdAt)}</td><td>${who(p)}</td><td><code>${esc(p.ref)}</code></td><td>${esc(p.description)}</td><td>${money(p.amount)}</td><td>${money(p.fee)}</td>
      <td>${p.fulfilledAt ? `<span class="pill ok">Paid out ${when(p.fulfilledAt)}</span>` : `<form data-act="fulfil" data-id="${esc(p.id)}"><input name="note" placeholder="Note (optional)"><button>Mark paid out</button></form>`}</td></tr>`).join('')}
    </table>`;
  },

  async bookings() {
    const [{bookings}, g] = await Promise.all([api('GET', '/bookings'), api('GET', '/garages')]);
    garages = g.garages;
    if (!bookings.length) return '<p class="empty">No bookings yet.</p>';
    const statuses = ['requested', 'quoted', 'confirmed', 'in_progress', 'completed', 'cancelled'];
    return `<p class="hint">Changing the status to quoted, confirmed, in progress, completed or cancelled messages the customer.</p>
    ${bookings.map(b => `<form class="card" data-act="booking" data-id="${esc(b.id)}">
      <div class="row"><b>${esc(b.types.join(' & '))}</b> · <code>${esc(b.car)}</code> · ${who(b)} <span class="pill">${esc(b.status.replace('_', ' '))}</span></div>
      <div class="muted">${esc(b.first || b.dates.join(', ') || 'Any date')} · ${esc(b.mode)} · ${esc(b.address)}${b.notes ? ` · “${esc(b.notes)}”` : ''} · requested ${when(b.createdAt)}</div>
      <div class="grid">
        <label>Status ${select('status', statuses, b.status)}</label>
        <label>Slot <input name="slot" value="${esc(b.slot)}" placeholder="2027-01-14 09:00"></label>
        <label>Garage <select name="garageId"><option value="">${esc(b.garage || '— choose —')}</option>${garages.filter(x => x.active).map(x => `<option value="${esc(x.id)}"${x.id === b.garageId ? ' selected' : ''}>${esc(x.name)} (${esc(x.postcode)})</option>`).join('')}</select></label>
        <label>Price £ <input name="price" type="number" step="0.01" min="0" value="${b.price ?? ''}"></label>
        <label>Reference <input name="reference" value="${esc(b.reference)}"></label>
      </div>
      <button>Save</button></form>`).join('')}`;
  },

  async perks() {
    const {requests} = await api('GET', '/perks');
    if (!requests.length) return '<p class="empty">No perk requests yet.</p>';
    return `<p class="hint">Scheduled, done and cancelled message the customer, with your note.</p>
    ${requests.map(r => `<form class="card" data-act="perk" data-id="${esc(r.id)}">
      <div class="row"><b>${esc(r.label)}</b>${r.car ? ` · <code>${esc(r.car)}</code>` : ''} · ${who(r)} <span class="pill">${esc(r.status)}</span></div>
      <div class="muted">${Object.entries(r.details || {}).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ') || 'No details'} · ${when(r.createdAt)}</div>
      <div class="grid"><label>Status ${select('status', ['requested', 'scheduled', 'done', 'cancelled'], r.status)}</label>
      <label class="wide">Note to customer <input name="staffNote" value="${esc(r.staffNote)}" placeholder="e.g. Mechanic arriving Tuesday 10am"></label></div>
      <button>Save</button></form>`).join('')}`;
  },

  async garages() {
    const {garages: list} = await api('GET', '/garages');
    garages = list;
    const form = (g = {}) => `<form class="card" data-act="garage" data-id="${esc(g.id || '')}">
      <div class="grid">
        <label>Name <input name="name" required value="${esc(g.name)}"></label>
        <label>Postcode <input name="postcode" value="${esc(g.postcode)}"></label>
        <label class="wide">Address <input name="address" value="${esc(g.address)}"></label>
        <label>Phone <input name="phone" value="${esc(g.phone)}"></label>
        <label>Email <input name="email" value="${esc(g.email)}"></label>
        <label>Website <input name="website" value="${esc(g.website)}"></label>
        <label>Rating (0–5) <input name="rating" type="number" step="0.1" min="0" max="5" value="${g.rating ?? ''}"></label>
        <label class="wide">Services (comma separated) <input name="services" value="${esc((g.services || []).join(', '))}" placeholder="MOT, Service, Tyre change, Brakes, Car wash"></label>
        <label class="wide">Modes <input name="modes" value="${esc((g.modes || []).join(', '))}" placeholder="collect, dropoff, mobile"></label>
        <label class="wide">Notes (staff only) <input name="notes" value="${esc(g.notes)}"></label>
        <label><input type="checkbox" name="active"${g.active === false ? '' : ' checked'}> Active</label>
      </div>
      <button>${g.id ? 'Save' : 'Add garage'}</button>${g.id ? ` <button type="button" class="danger" data-del="${esc(g.id)}">Delete</button>` : ''}</form>`;
    return `<h3>Add a garage</h3>${form()}<h3>${list.length} garages</h3>${list.map(form).join('')}`;
  },

  async feedback() {
    const {feedback} = await api('GET', '/feedback');
    if (!feedback.length) return '<p class="empty">No feedback yet.</p>';
    return feedback.map(f => `<form class="card" data-act="feedback" data-id="${esc(f.id)}">
      <div class="row"><span class="pill ${f.kind === 'bug' ? 'bad' : ''}">${esc(f.kind)}</span> ${who(f)} · ${esc(f.screen)} · ${esc(f.device)} · v${esc(f.appVersion)} · ${when(f.createdAt)}</div>
      <p class="msg">${esc(f.message)}</p>
      <div class="grid"><label>Status ${select('status', ['new', 'triaged', 'in_progress', 'fixed', 'wont_fix', 'duplicate'], f.status)}</label>
      <label>Severity ${select('severity', ['', 'critical', 'major', 'minor', 'cosmetic'], f.severity || '')}</label>
      <label class="wide">Note <input name="staffNote" value="${esc(f.staffNote)}"></label></div>
      <button>Save</button></form>`).join('');
  },

  async users() {
    const {users} = await api('GET', '/users');
    return `<table><tr><th>Joined</th><th>Email</th><th>Mobile</th><th>Plan</th><th>Last sync</th></tr>
    ${users.map(u => `<tr><td>${when(u.createdAt)}</td><td>${esc(u.email)}</td><td>${esc(u.phone)}</td><td>${esc(u.plan)} <span class="muted">${esc(u.planStatus)}</span></td><td>${when(u.syncedAt)}</td></tr>`).join('')}</table>`;
  },
};

let current = 'overview';
async function show(tab) {
  current = tab;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#view').innerHTML = '<p class="empty">Loading…</p>';
  try {
    $('#view').innerHTML = await views[tab]();
  } catch (err) {
    $('#view').innerHTML = `<p class="empty">${esc(err.message)}</p>`;
  }
}

const list = value => value.split(',').map(s => s.trim()).filter(Boolean);
const actions = {
  fulfil: (id, f) => api('POST', `/payments/${id}/fulfilled`, f.note ? {note: f.note} : undefined),
  booking: (id, f) => {
    const g = garages.find(x => x.id === f.garageId);
    return api('PATCH', `/bookings/${id}`, {
      status: f.status, slot: f.slot || null, price: f.price === '' ? null : Number(f.price), reference: f.reference || null,
      ...(g && {garageId: g.id, garage: g.name}),
    });
  },
  perk: (id, f) => api('PATCH', `/perks/${id}`, {status: f.status, staffNote: f.staffNote || null}),
  feedback: (id, f) => api('PATCH', `/feedback/${id}`, {status: f.status, severity: f.severity || null, staffNote: f.staffNote || null}),
  garage: (id, f, form) => {
    const body = {name: f.name, postcode: f.postcode, address: f.address, phone: f.phone, email: f.email, website: f.website, notes: f.notes,
      rating: f.rating === '' ? null : Number(f.rating), services: list(f.services), modes: list(f.modes), active: form.elements.active.checked};
    return id ? api('PATCH', `/garages/${id}`, body) : api('POST', '/garages', body);
  },
};

document.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  if (form.id === 'login') {
    token = form.elements.token.value.trim();
    try {
      await api('GET', '/summary');
      sessionStorage.setItem('fleet-admin', token);
      $('#login').hidden = true;
      $('#app').hidden = false;
      show('overview');
    } catch (err) { toast('That token didn’t work.', true); }
    return;
  }
  const act = actions[form.dataset.act];
  if (!act) return;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    await act(form.dataset.id, Object.fromEntries(new FormData(form)), form);
    toast('Saved.');
    show(current);
  } catch (err) {
    toast(err.message, true);
    button.disabled = false;
  }
});

document.addEventListener('click', async event => {
  const tab = event.target.closest('[data-tab],[data-go]');
  if (tab) show(tab.dataset.tab || tab.dataset.go);
  const del = event.target.closest('[data-del]');
  if (del && confirm('Delete this garage? Bookings keep its name.')) {
    try { await api('DELETE', `/garages/${del.dataset.del}`); toast('Deleted.'); show('garages'); } catch (err) { toast(err.message, true); }
  }
  if (event.target.id === 'signout') signOut();
});

if (token) {
  $('#login').hidden = true;
  $('#app').hidden = false;
  show('overview');
}
