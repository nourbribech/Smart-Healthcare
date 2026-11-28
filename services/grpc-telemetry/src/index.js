import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO = path.resolve(__dirname, '../../../contracts/telemetry.proto');
const PORT = process.env.PORT || 50051;

// Read the .proto at startup and turn it into JS objects (no code generation step)
const def = protoLoader.loadSync(PROTO, {
  keepCase: true,   // keep snake_case field names (patient_id), exactly as in the .proto
  longs: String,
  enums: String,    // enums travel as numbers, but we see 'CRITICAL' instead of 2
  defaults: true,   // missing fields get their default (0, '', false) instead of undefined
  oneofs: true,
});
const { telemetry } = grpc.loadPackageDefinition(def);

// ---------- in-memory state ----------
const bus = new EventEmitter();   // internal "alert bus": producers emit, subscribers listen
bus.setMaxListeners(100);
const latest = new Map();         // patient_id -> last Vital
const lastRaised = new Map();     // "patient|type" -> timestamp of last alert (cooldown)
const COOLDOWN_MS = 30_000;
const RANK = { INFO: 0, WARNING: 1, CRITICAL: 2 };

// ---------- threshold rules (illustrative, not medical guidance) ----------
function evaluate(v) {
  const checks = []; // [type, severity, message, value]
  if (v.heart_rate > 140)                     checks.push(['TACHYCARDIA', 'CRITICAL', `Heart rate ${v.heart_rate} bpm`, v.heart_rate]);
  if (v.heart_rate > 0 && v.heart_rate < 40)  checks.push(['BRADYCARDIA', 'CRITICAL', `Heart rate ${v.heart_rate} bpm`, v.heart_rate]);
  if (v.spo2 > 0 && v.spo2 < 90)              checks.push(['HYPOXIA', 'CRITICAL', `SpO2 ${v.spo2}%`, v.spo2]);
  else if (v.spo2 >= 90 && v.spo2 <= 93)      checks.push(['HYPOXIA', 'WARNING', `SpO2 ${v.spo2}%`, v.spo2]);
  if (v.systolic > 180)                       checks.push(['HYPERTENSION', 'WARNING', `Systolic ${v.systolic} mmHg`, v.systolic]);
  if (v.temperature > 39.5)                   checks.push(['FEVER', 'WARNING', `Temperature ${v.temperature.toFixed(1)} C`, v.temperature]);
  if (v.fall_detected)                        checks.push(['FALL', 'CRITICAL', 'Fall detected', 1]);

  const alerts = [];
  for (const [type, severity, message, value] of checks) {
    // Cooldown: same patient + same type at most once every 30 s
    const key = `${v.patient_id}|${type}`;
    if (Date.now() - (lastRaised.get(key) ?? 0) < COOLDOWN_MS) continue;
    lastRaised.set(key, Date.now());
    alerts.push({ id: randomUUID(), patient_id: v.patient_id, type, severity, message, value,
                  timestamp: new Date().toISOString() });
  }
  return alerts;
}

// ---------- RPC handlers ----------

// Client streaming: one 'data' event per Vital the sensor writes
function streamVitals(call, callback) {
  let received = 0, raised = 0;
  call.on('data', v => {
    received++;
    latest.set(v.patient_id, v);
    for (const a of evaluate(v)) {
      raised++;
      console.log(`ALERT ${a.severity} ${a.type} ${a.patient_id}: ${a.message}`);
      bus.emit('alert', a);
    }
  });
  call.on('end', () => callback(null, { received, alerts_raised: raised })); // sensor finished cleanly
  call.on('error', () => {});                                                  // sensor vanished: not fatal
}

// Server streaming: keep the call open and write every matching alert into it
function subscribeAlerts(call) {
  const { patient_id, min_severity } = call.request;
  const min = RANK[min_severity] ?? 0;
  const handler = a => {
    if ((!patient_id || patient_id === a.patient_id) && RANK[a.severity] >= min) call.write(a);
  };
  bus.on('alert', handler);
  const cleanup = () => bus.off('alert', handler); // IMPORTANT: avoid leaking listeners
  call.on('cancelled', cleanup);
  call.on('close', cleanup);
  console.log(`subscriber connected (patient=${patient_id || 'all'}, min=${min_severity})`);
}

// Unary
function getLatestVitals(call, callback) {
  const v = latest.get(call.request.patient_id);
  if (!v) return callback({ code: grpc.status.NOT_FOUND, message: 'No data for this patient' });
  callback(null, v);
}

// ---------- server ----------
const server = new grpc.Server();
server.addService(telemetry.Telemetry.service, { streamVitals, subscribeAlerts, getLatestVitals });
// 0.0.0.0 = listen on every network interface (required for Docker port mapping)
server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), err => {
  if (err) throw err;
  console.log(`gRPC telemetry on :${PORT}`);
});