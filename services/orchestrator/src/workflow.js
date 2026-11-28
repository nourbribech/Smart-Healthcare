// The business process: "automatic handling of a home medical alert".
//
//   INFO      -> logged only, no workflow
//   WARNING   -> check coverage (SOAP), book urgent slot (REST), publish brief (GraphQL)
//   CRITICAL  -> same as WARNING + dispatch an ambulance (REST)
//
// Policy: emergency care is NEVER blocked by insurance. If rights are expired
// or the SOAP service is down, the workflow continues with coverageOk = false.
import { randomUUID } from 'node:crypto';
import { withRetry, postJson, getJson, graphql, soapCall } from './clients.js';

export const incidents = [];      // newest first (in memory: lost on restart)
const processed = new Set();      // alert ids already handled (idempotency)

export async function handleAlert(alert, deps, notify) {
  // Idempotency: a reconnect or a duplicate message must not trigger a second ambulance
  if (processed.has(alert.id)) return null;
  processed.add(alert.id);

  const inc = {
    id: randomUUID(), alert, status: 'RUNNING', steps: [],
    startedAt: new Date().toISOString(), finishedAt: null,
  };
  incidents.unshift(inc);
  notify(inc);

  // Run one step: time it, retry it, record success or failure, NEVER throw
  const step = async (name, protocol, fn) => {
    const t0 = Date.now();
    try {
      const out = await withRetry(fn);
      inc.steps.push({ name, protocol, ok: true, ms: Date.now() - t0, out });
      notify(inc);
      return out;
    } catch (e) {
      inc.steps.push({ name, protocol, ok: false, ms: Date.now() - t0, error: String(e.message ?? e) });
      notify(inc);
      return null;
    }
  };

  // Step 1 (gRPC): the alert itself is the trigger
  inc.steps.push({ name: 'Alert received', protocol: 'gRPC', ok: true, ms: 0,
                   out: { type: alert.type, severity: alert.severity, message: alert.message } });

  if (alert.severity === 'INFO') {
    return finish(inc, notify, 'LOGGED');
  }

  // Step 2 (SOAP): insurance coverage for an emergency consultation
  const coverage = await step('Check insurance coverage', 'SOAP', () =>
    soapCall(deps.getSoapClient, 'verifierDroitsCNAM', { patientId: alert.patient_id, codeActe: 'URG' }));

  // Step 3 (REST): book the earliest emergency slot
  const appointment = await step('Book urgent slot', 'REST', () =>
    postJson(`${deps.restUrl}/api/v1/appointments`, {
      patientId: alert.patient_id, type: 'URGENCE', reason: `${alert.type}: ${alert.message}`,
    }));

  // Step 4 (REST, CRITICAL only): ambulance to the patient's home address
  let dispatch = null;
  if (alert.severity === 'CRITICAL') {
    dispatch = await step('Dispatch ambulance', 'REST', async () => {
      // look up the home address first; an unknown patient (404) stops this step
      const patient = await getJson(`${deps.restUrl}/api/v1/patients/${alert.patient_id}`);
      return postJson(`${deps.restUrl}/api/v1/ambulance-dispatches`, {
        patientId: alert.patient_id,
        location: { address: patient.address },
        priority: 'CRITICAL',
      });
    });
  }

  // Step 5 (GraphQL): consolidated brief for the doctor's dashboard
  const brief = await step('Publish emergency brief', 'GraphQL', () =>
    graphql(deps.graphqlUrl,
      `mutation($i: EmergencyBriefInput!) { publishEmergencyBrief(input: $i) { id status } }`,
      { i: {
          patientId: alert.patient_id, alertId: alert.id, alertType: alert.type,
          severity: alert.severity, alertMessage: alert.message,
          coverageOk: coverage?.droitsOuverts === true,          // unknown (SOAP down) counts as not covered
          reimbursementRate: coverage?.tauxRemboursement ?? null,
          appointmentId: appointment?.id ?? null,
          ambulanceDispatchId: dispatch?.id ?? null,
      } }));

  const allOk = inc.steps.every(s => s.ok);
  return finish(inc, notify, allOk ? 'COMPLETED' : brief ? 'DEGRADED' : 'FAILED');
}

function finish(inc, notify, status) {
  inc.status = status;
  inc.finishedAt = new Date().toISOString();
  notify(inc);
  console.log(`incident ${inc.id.slice(0, 8)} ${inc.alert.patient_id} ${inc.alert.type} -> ${status}`);
  return inc;
}