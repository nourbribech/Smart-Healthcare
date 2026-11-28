// Virtual IoT sensor: streams one measurement per second to the telemetry service.
// Usage: node src/index.js <patientId> [scenario]
//   scenarios: normal (default) | tachycardia | hypoxia | fall
//   e.g.  node src/index.js P001 tachycardia   -> crisis starts after 10 s
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const def = protoLoader.loadSync(path.resolve(__dirname, '../../../contracts/telemetry.proto'),
  { keepCase: true, longs: String, enums: String, defaults: true });
const { telemetry } = grpc.loadPackageDefinition(def);

const target = process.env.GRPC_ADDR ?? 'localhost:50051';
const patientId = process.argv[2] ?? 'P001';
const scenario = process.argv[3] ?? 'normal';
const CRISIS_AFTER = Number(process.env.CRISIS_AFTER ?? 10); // seconds of normal data first

const client = new telemetry.Telemetry(target, grpc.credentials.createInsecure());
// Open ONE long-lived client-streaming call; the callback runs once, when the stream ends
const call = client.StreamVitals((err, summary) => {
  if (err) console.error('stream failed:', err.message);
  else console.log(`stream ended: ${summary.received} sent, ${summary.alerts_raised} alerts raised`);
  process.exit(err ? 1 : 0);
});

const rnd = (a, b) => Math.round(a + Math.random() * (b - a));
let tick = 0;

const timer = setInterval(() => {
  tick++;
  const crisis = tick > CRISIS_AFTER;
  const v = {
    patient_id: patientId,
    device_id: `DEV-${patientId}`,
    heart_rate: crisis && scenario === 'tachycardia' ? rnd(150, 175) : rnd(62, 85),
    spo2:       crisis && scenario === 'hypoxia'     ? rnd(82, 88)   : rnd(95, 99),
    systolic: rnd(115, 130),
    diastolic: rnd(70, 85),
    temperature: 36.6 + Math.random() * 0.5,
    fall_detected: crisis && scenario === 'fall' && tick === CRISIS_AFTER + 1, // a fall is a single event
    timestamp: new Date().toISOString(),
  };
  call.write(v);
  console.log(`#${tick} ${patientId} HR=${v.heart_rate} SpO2=${v.spo2}${v.fall_detected ? ' FALL!' : ''}`);
}, 1000);

// Ctrl+C: stop sending and close the stream properly so the server sends its summary
process.on('SIGINT', () => { clearInterval(timer); call.end(); });