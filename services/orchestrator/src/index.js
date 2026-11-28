import express from 'express';
import cors from 'cors';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { handleAlert, incidents } from './workflow.js';
import { soapClientFactory, soapCall } from './clients.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8004;
const cfg = {
  restUrl:      process.env.REST_URL      ?? 'http://localhost:8002',
  graphqlUrl:   process.env.GRAPHQL_URL   ?? 'http://localhost:8003/graphql',
  soapWsdl:     process.env.SOAP_WSDL     ?? 'http://localhost:8001/ehr?wsdl',
  soapEndpoint: process.env.SOAP_ENDPOINT ?? 'http://localhost:8001/ehr',
  grpcAddr:     process.env.GRPC_ADDR     ?? 'localhost:50051',
};

const deps = {
  restUrl: cfg.restUrl,
  graphqlUrl: cfg.graphqlUrl,
  getSoapClient: soapClientFactory(cfg.soapWsdl, cfg.soapEndpoint),
};

// ---------- live feed to browsers (Server-Sent Events) ----------
const sseClients = new Set();
const notify = inc => { for (const res of sseClients) res.write(`data: ${JSON.stringify(inc)}\n\n`); };

// ---------- trigger: subscribe to the gRPC alert stream, reconnect if it drops ----------
const def = protoLoader.loadSync(path.resolve(__dirname, '../../../contracts/telemetry.proto'),
  { keepCase: true, longs: String, enums: String, defaults: true });
const { telemetry } = grpc.loadPackageDefinition(def);
const grpcClient = new telemetry.Telemetry(cfg.grpcAddr, grpc.credentials.createInsecure());

function subscribe() {
  const stream = grpcClient.SubscribeAlerts({ patient_id: '', min_severity: 'INFO' });
  let retried = false;
  const retry = why => {
    if (retried) return;               // 'error' and 'end' can both fire: reconnect only once
    retried = true;
    console.log(`alert stream ${why}, reconnecting in 3 s`);
    setTimeout(subscribe, 3000);
  };
  stream.on('metadata', () => console.log(`subscribed to alerts on ${cfg.grpcAddr}`));
  stream.on('data', alert => handleAlert(alert, deps, notify).catch(console.error));
  stream.on('error', e => retry(`error (${e.code})`));
  stream.on('end', () => retry('ended'));
}
subscribe();

// ---------- HTTP API ----------
const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.get('/workflows/incidents', (_req, res) => res.json(incidents));

app.get('/workflows/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// Inject a fake alert (demo/testing without the sensor). Body fields override the defaults.
app.post('/workflows/simulate-alert', (req, res) => {
  const alert = {
    id: randomUUID(), patient_id: 'P001', type: 'TACHYCARDIA', severity: 'CRITICAL',
    message: 'Simulated alert', value: 160, timestamp: new Date().toISOString(),
    ...req.body,
  };
  if (!['INFO', 'WARNING', 'CRITICAL'].includes(alert.severity)) {
    return res.status(400).json({ error: 'VALIDATION', details: ['severity must be INFO, WARNING or CRITICAL'] });
  }
  handleAlert(alert, deps, notify).catch(console.error);
  res.status(202).json({ accepted: alert.id }); // 202 Accepted: processing continues in the background
});

// JSON facade over the SOAP coverage check (handy for the web client)
app.get('/insurance/:patientId', async (req, res) => {
  try {
    const r = await soapCall(deps.getSoapClient, 'verifierDroitsCNAM',
                             { patientId: req.params.patientId, codeActe: req.query.acte ?? 'C' });
    res.json(r);
  } catch (e) {
    res.status(e.retryable === false ? 404 : 502).json({ error: e.message });
  }
});

app.listen(PORT, () => console.log(`Orchestrator on :${PORT}`));