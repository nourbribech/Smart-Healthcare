import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createYoga, createSchema } from 'graphql-yoga';
import { GraphQLError } from 'graphql';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { patients, vitals, alerts, treatments, briefs } from './data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8003;
const REST_URL = process.env.REST_URL ?? 'http://localhost:8002';
const GRPC_ADDR = process.env.GRPC_ADDR ?? 'localhost:50051';

const typeDefs = fs.readFileSync(path.resolve(__dirname, '../../../contracts/schema.graphql'), 'utf8');

// ---------- clients for the other services (level 2: consolidation) ----------
const def = protoLoader.loadSync(path.resolve(__dirname, '../../../contracts/telemetry.proto'),
  { keepCase: true, longs: String, enums: String, defaults: true });
const { telemetry } = grpc.loadPackageDefinition(def);
const telemetryClient = new telemetry.Telemetry(GRPC_ADDR, grpc.credentials.createInsecure());

// gRPC unary call wrapped in a Promise, with a 1 s deadline.
// Returns null if the service is down or has no data: the dashboard must keep working.
function getLiveVital(patientId) {
  return new Promise(resolve => {
    const deadline = new Date(Date.now() + 1000);
    telemetryClient.GetLatestVitals({ patient_id: patientId }, { deadline }, (err, v) => {
      if (err) return resolve(null);
      // translate the gRPC contract (snake_case) into the GraphQL contract (camelCase)
      resolve({ heartRate: v.heart_rate, spo2: v.spo2, systolic: v.systolic, diastolic: v.diastolic,
                temperature: v.temperature, timestamp: v.timestamp, live: true });
    });
  });
}

async function getAppointments(patientId) {
  try {
    const r = await fetch(`${REST_URL}/api/v1/appointments?patientId=${encodeURIComponent(patientId)}`,
                          { signal: AbortSignal.timeout(1000) });
    return r.ok ? await r.json() : [];
  } catch {
    return []; // REST portal down: show no appointments rather than failing the whole query
  }
}

const notFound = what => new GraphQLError(`${what} not found`, { extensions: { code: 'NOT_FOUND' } });

// ---------- resolvers: one function per field that needs computing ----------
const resolvers = {
  Query: {
    patient: (_, { id }) => patients.find(p => p.id === id) ?? null,
    patients: (_, { ward, pathology, risk }) =>
      patients.filter(p =>
        (!ward || p.ward === ward) &&
        (!pathology || p.pathology === pathology) &&
        (!risk || p.risk === risk)),
    emergencyBriefs: (_, { status }) => briefs.filter(b => !status || b.status === status),
    emergencyBrief: (_, { id }) => briefs.find(b => b.id === id) ?? null,
  },

  Mutation: {
    publishEmergencyBrief: (_, { input }) => {
      if (!patients.some(p => p.id === input.patientId)) throw notFound(`Patient ${input.patientId}`);
      // store the alert so the brief (and the patient's alert list) can reference it
      if (!alerts.some(a => a.id === input.alertId)) {
        alerts.push({ id: input.alertId, patientId: input.patientId, type: input.alertType,
                      severity: input.severity, message: input.alertMessage,
                      timestamp: new Date().toISOString(), acknowledged: false });
      }
      const brief = {
        id: randomUUID(), patientId: input.patientId, alertId: input.alertId,
        coverageOk: input.coverageOk, reimbursementRate: input.reimbursementRate,
        appointmentId: input.appointmentId, ambulanceDispatchId: input.ambulanceDispatchId,
        createdAt: new Date().toISOString(), status: 'OPEN',
      };
      briefs.unshift(brief); // newest first
      return brief;
    },
    acknowledgeBrief: (_, { id }) => {
      const b = briefs.find(x => x.id === id);
      if (!b) throw notFound(`Brief ${id}`);
      b.status = 'ACKNOWLEDGED';
      return b;
    },
    acknowledgeAlert: (_, { id }) => {
      const a = alerts.find(x => x.id === id);
      if (!a) throw notFound(`Alert ${id}`);
      a.acknowledged = true;
      return a;
    },
  },

  // Field resolvers: run ONLY when the client asks for that field
  Patient: {
    vitals: async (p, { last }) => {
      const history = vitals.filter(v => v.patientId === p.id);
      const live = await getLiveVital(p.id);                 // level 2: gRPC
      const all = live ? [...history, live] : history;
      return all.slice(-Math.max(1, last));
    },
    alerts: (p, { since }) =>
      alerts.filter(a => a.patientId === p.id && (!since || a.timestamp >= since)),
    treatment: p => treatments.filter(t => t.patientId === p.id),
    appointments: p => getAppointments(p.id),               // level 2: REST
  },

  EmergencyBrief: {
    patient: b => patients.find(p => p.id === b.patientId),
    alert: b => alerts.find(a => a.id === b.alertId),
  },
};

const yoga = createYoga({ schema: createSchema({ typeDefs, resolvers }), graphqlEndpoint: '/graphql' });

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok' }));
  }
  return yoga(req, res);
});
server.listen(PORT, () => console.log(`GraphQL dashboard on :${PORT}/graphql`));