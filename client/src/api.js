// Every call the web app makes goes through here, and ONLY to the gateway.
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8090';

let token = null;
export const setToken = t => { token = t; };
const authHeader = () => (token ? { Authorization: `Bearer ${token}` } : {});

// JSON request helper: adds the token, sends/reads JSON, turns HTTP errors into exceptions
async function request(url, { method = 'GET', body } = {}) {
  const r = await fetch(BASE + url, {
    method,
    headers: { ...authHeader(), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.details?.join(', ') || j.error || `${r.status} ${r.statusText}`);
  }
  return r.status === 204 ? null : r.json();
}

// ---------- gateway ----------
export const login = (username, role, patientId) =>
  request('/auth/login', { method: 'POST', body: { username, role, patientId } });

export async function getHealth() {
  const r = await fetch(`${BASE}/health`);   // 503 still carries a useful body
  return r.json();
}

// ---------- REST (patient portal) ----------
export const rest = (path, options) => request(`/rest/api/v1${path}`, options);

// ---------- GraphQL (doctor dashboard) ----------
export async function graphql(query, variables) {
  const r = await fetch(`${BASE}/graphql`, {
    method: 'POST',
    headers: { ...authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !j.errors) throw new Error(j.details?.join(', ') || j.error || r.statusText);
  if (j.errors) throw new Error(j.errors[0].message);
  return j.data;
}

// ---------- SOAP (insurance) : build the XML envelope by hand, parse the XML answer ----------
const xmlEscape = s => String(s).replace(/[<>&'"]/g,
  c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

export async function checkCoverage(patientId, codeActe) {
  const requestXml =
`<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ehr="http://hopital.tn/ehr">
  <soapenv:Body>
    <ehr:verifierDroitsCNAMRequest>
      <ehr:patientId>${xmlEscape(patientId)}</ehr:patientId>
      <ehr:codeActe>${xmlEscape(codeActe)}</ehr:codeActe>
    </ehr:verifierDroitsCNAMRequest>
  </soapenv:Body>
</soapenv:Envelope>`;
  const r = await fetch(`${BASE}/soap/ehr`, {
    method: 'POST',
    headers: { ...authHeader(), 'Content-Type': 'text/xml; charset=utf-8',
               SOAPAction: '"http://hopital.tn/ehr/verifierDroitsCNAM"' },
    body: requestXml,
  });
  const responseXml = await r.text();
  if (r.status === 401 || r.status === 403) throw new Error(JSON.parse(responseXml).error);

  const doc = new DOMParser().parseFromString(responseXml, 'text/xml');
  const get = tag => doc.getElementsByTagNameNS('*', tag)[0]?.textContent
                  ?? doc.getElementsByTagName(tag)[0]?.textContent;
  const fault = get('faultstring');
  return {
    requestXml, responseXml,
    fault: fault ? `${get('detail')}: ${fault}` : null,
    droitsOuverts: get('droitsOuverts') === 'true',
    tauxRemboursement: Number(get('tauxRemboursement')),
    plafondRestant: Number(get('plafondRestant')),
    message: get('message'),
  };
}

// ---------- Orchestrator ----------
export const getIncidents = () => request('/orchestrator/workflows/incidents');
export const simulateAlert = alert =>
  request('/orchestrator/workflows/simulate-alert', { method: 'POST', body: alert });

// Server-Sent Events: EventSource can't send headers, so the token goes in the URL.
// The browser reconnects automatically if the connection drops.
export function subscribeIncidents(onIncident, onStatus) {
  const es = new EventSource(`${BASE}/orchestrator/workflows/stream?token=${encodeURIComponent(token)}`);
  es.onopen = () => onStatus?.('live');
  es.onerror = () => onStatus?.('reconnecting');
  es.onmessage = e => onIncident(JSON.parse(e.data));
  return () => es.close();   // cleanup function
}

// ---------- shared constants ----------
export const PATIENT_IDS = ['P001', 'P002', 'P003', 'P004', 'P005'];