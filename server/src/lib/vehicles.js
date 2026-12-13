// UK vehicle lookups: DVLA Vehicle Enquiry Service (tax, MOT status, make, colour)
// and DVSA MOT History (MOT tests, mileage, advisories, recalls).
// Both clients take an injectable fetch so tests never hit the network.

const TIMEOUT_MS = 8000;

export class LookupError extends Error {
  constructor(source, status, message) {
    super(message || `${source} lookup failed (${status})`);
    this.source = source;
    this.status = status;
    this.notFound = status === 404;
  }
}

export const normaliseReg = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isValidReg = value => /^[A-Z0-9]{2,8}$/.test(normaliseReg(value));

// DVLA Vehicle Enquiry Service. Docs: https://developer-portal.driver-vehicle-licensing.api.gov.uk/
export function createDvla({apiKey, baseUrl}, fetchImpl = fetch) {
  return {
    async lookup(reg) {
      const res = await fetchImpl(`${baseUrl}/vehicle-enquiry/v1/vehicles`, {
        method: 'POST',
        headers: {'x-api-key': apiKey, 'content-type': 'application/json', accept: 'application/json'},
        body: JSON.stringify({registrationNumber: reg}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new LookupError('dvla', res.status);
      return res.json();
    },
  };
}

// DVSA MOT History API (OAuth2 client credentials + API key).
// Docs: https://documentation.history.mot.api.gov.uk/
export function createMot({clientId, clientSecret, apiKey, tokenUrl, scope, baseUrl}, fetchImpl = fetch) {
  let token = null;
  let expires = 0;

  async function accessToken() {
    if (token && Date.now() < expires - 60_000) return token;
    const res = await fetchImpl(tokenUrl, {
      method: 'POST',
      headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope}).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new LookupError('mot', res.status, `MOT token request failed (${res.status})`);
    const data = await res.json();
    token = data.access_token;
    expires = Date.now() + (Number(data.expires_in) || 3600) * 1000;
    return token;
  }

  return {
    async lookup(reg) {
      const res = await fetchImpl(`${baseUrl}/v1/trade/vehicles/registration/${encodeURIComponent(reg)}`, {
        headers: {authorization: `Bearer ${await accessToken()}`, 'x-api-key': apiKey, accept: 'application/json'},
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 401) token = null; // force a fresh token next time
      if (!res.ok) throw new LookupError('mot', res.status);
      return res.json();
    },
  };
}

const titleCase = value => value
  ? String(value).toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase())
  : null;
const day = value => (value ? String(value).slice(0, 10) : null);
const latest = dates => dates.filter(Boolean).sort().at(-1) || null;
const milesOf = test => (test ? (test.unit === 'km' ? Math.round(test.mileage * 0.621371) : test.mileage) : null);
const recallOf = value => (value === 'Yes' ? true : value === 'No' ? false : null);

function testOf(test) {
  const defects = test.defects || [];
  const mileage = Number.parseInt(test.odometerValue, 10);
  return {
    date: day(test.completedDate),
    result: test.testResult === 'PASSED' ? 'pass' : test.testResult === 'FAILED' ? 'fail' : String(test.testResult || '').toLowerCase(),
    expiry: day(test.expiryDate),
    mileage: Number.isFinite(mileage) ? mileage : null,
    unit: test.odometerUnit === 'KM' ? 'km' : 'mi',
    advisories: defects.filter(d => d.type === 'ADVISORY' || d.type === 'MINOR').map(d => d.text),
    failures: defects.filter(d => !['ADVISORY', 'MINOR', 'USER ENTERED'].includes(d.type)).map(d => ({text: d.text, dangerous: Boolean(d.dangerous)})),
  };
}

// Merge both answers into the shape the app stores on a car. Either side may be null.
export function vehicleFrom(reg, dvla, mot) {
  const tests = (mot?.motTests || []).map(testOf).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const passExpiries = tests.filter(t => t.result === 'pass').map(t => t.expiry);
  const year = dvla?.yearOfManufacture || Number.parseInt(String(mot?.manufactureDate || '').slice(0, 4), 10) || null;
  return {
    reg,
    make: titleCase(dvla?.make || mot?.make),
    model: titleCase(mot?.model),
    colour: titleCase(dvla?.colour || mot?.primaryColour),
    year,
    fuel: titleCase(dvla?.fuelType || mot?.fuelType),
    engineCc: dvla?.engineCapacity || Number.parseInt(mot?.engineSize, 10) || null,
    firstRegistered: dvla?.monthOfFirstRegistration || day(mot?.registrationDate) || null,
    taxStatus: dvla?.taxStatus || null,
    taxDue: day(dvla?.taxDueDate),
    motStatus: dvla?.motStatus || null,
    motDue: latest([...passExpiries, day(mot?.motTestDueDate), day(dvla?.motExpiryDate)]),
    recall: recallOf(mot?.hasOutstandingRecall),
    mileage: milesOf(tests.find(t => t.mileage !== null)), // latest recorded reading, in miles
    motTests: tests.slice(0, 5),
    sources: {dvla: Boolean(dvla), mot: Boolean(mot)},
  };
}
