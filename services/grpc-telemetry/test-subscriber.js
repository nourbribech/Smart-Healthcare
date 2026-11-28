// Listens to the alert stream: this is what the orchestrator will do.
// Usage: node test-subscriber.js [patientId] [minSeverity]
//        node test-subscriber.js              -> all patients, all severities
//        node test-subscriber.js P001 CRITICAL
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const def = protoLoader.loadSync(path.resolve(__dirname, '../../contracts/telemetry.proto'),
  { keepCase: true, longs: String, enums: String, defaults: true });
const { telemetry } = grpc.loadPackageDefinition(def);

const client = new telemetry.Telemetry(process.env.GRPC_ADDR ?? 'localhost:50051', grpc.credentials.createInsecure());
const [patient_id = '', min_severity = 'INFO'] = process.argv.slice(2);

const stream = client.SubscribeAlerts({ patient_id, min_severity });
console.log(`listening for alerts (patient=${patient_id || 'all'}, min=${min_severity}) ... Ctrl+C to stop`);
stream.on('data', a => console.log(`[${a.timestamp}] ${a.severity} ${a.type} ${a.patient_id}: ${a.message}`));
stream.on('error', e => { if (e.code !== grpc.status.CANCELLED) console.error('stream error:', e.message); });
process.on('SIGINT', () => { stream.cancel(); process.exit(0); });