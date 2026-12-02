import express from 'express';
import cors from 'cors';
import morgan from 'morgan'; //request logging
import rateLimit from 'express-rate-limit'; //limits how many requests each client can make
import jwt from 'jsonwebtoken';
import { createProxyMiddleware } from 'http-proxy-middleware'; //reverse proxy
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8090;

// Where each service lives (overridden by environment variables in Docker)
const T = {
  rest: process.env.REST_URL    ?? 'http://localhost:8002',
  soap: process.env.SOAP_URL    ?? 'http://localhost:8001',
  gql:  process.env.GRAPHQL_URL ?? 'http://localhost:8003',
  orch: process.env.ORCH_URL    ?? 'http://localhost:8004',
  grpc: process.env.GRPC_ADDR   ?? 'localhost:50051',
};

// Auth settings. FAKE login for the project: no passwords, the user picks a role.
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-me';
const AUTH_REQUIRED = process.env.AUTH_REQUIRED !== 'false';
const ROLES = ['patient', 'doctor', 'admin'];

// Which roles may use which route prefix
const ACCESS = {
  '/rest':         ['patient', 'doctor', 'admin'],
  '/soap':         ['doctor', 'admin'],
  '/graphql':      ['doctor', 'admin'],
  '/orchestrator': ['doctor', 'admin'],
  '/telemetry':    ['doctor', 'admin'],
};

const app = express();

// ---------- 1. cross-cutting middleware (runs for every request) ----------
app.use(cors());
// log method, path (WITHOUT the query string, which may contain a token), status, duration
morgan.token('path', req => req.originalUrl.split('?')[0]);
app.use(morgan(':method :path :status :response-time ms'));
app.use(rateLimit({ windowMs: 60_000, limit: 300 }));   // max 300 requests / minute / IP

// ---------- 2. public routes ----------

// Fake login: returns a signed token carrying the role (and patientId for patients)
app.post('/auth/login', express.json(), (req, res) => {
  const { username, role, patientId } = req.body ?? {};
  if (!username || !ROLES.includes(role)) {
    return res.status(400).json({ error: 'VALIDATION', details: ['username and role (patient|doctor|admin) are required'] });
  }
  if (role === 'patient' && !patientId) {
    return res.status(400).json({ error: 'VALIDATION', details: ['patientId is required for role patient'] });
  }
  const token = jwt.sign({ sub: username, role, patientId }, JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, role, patientId });
});

// gRPC client, used by the health check and the protocol-translation route
const def = protoLoader.loadSync(path.resolve(__dirname, '../../../contracts/telemetry.proto'),
  { keepCase: true, longs: String, enums: String, defaults: true });
const { telemetry } = grpc.loadPackageDefinition(def);
const grpcClient = new telemetry.Telemetry(T.grpc, grpc.credentials.createInsecure());

// Aggregated health: is every service reachable?
async function httpUp(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; }
}
function grpcUp() {
  return new Promise(resolve =>
    grpcClient.waitForReady(new Date(Date.now() + 1000), err => resolve(!err)));
}
app.get('/health', async (_req, res) => {
  const [rest, soap, graphql, orchestrator, telemetryUp] = await Promise.all([
    httpUp(`${T.rest}/health`), httpUp(`${T.soap}/health`), httpUp(`${T.gql}/health`),
    httpUp(`${T.orch}/health`), grpcUp(),
  ]);
  const services = { rest, soap, graphql, orchestrator, telemetry: telemetryUp };
  const allUp = Object.values(services).every(Boolean);
  res.status(allUp ? 200 : 503).json({ status: allUp ? 'ok' : 'degraded', gateway: true, services });
});

// ---------- 3. authentication + authorization ----------
function authorize(req, res, next) {
  if (!AUTH_REQUIRED) return next();
  const prefix = Object.keys(ACCESS).find(p => req.path === p || req.path.startsWith(p + '/'));
  if (!prefix) return next();                     // not a protected prefix

  // Token from "Authorization: Bearer <token>", or ?token=... (browsers' EventSource can't send headers)
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token;
  if (!token) return res.status(401).json({ error: 'UNAUTHENTICATED', details: ['missing token'] });

  try {
    req.user = jwt.verify(token, JWT_SECRET);     // checks signature AND expiry
  } catch {
    return res.status(401).json({ error: 'UNAUTHENTICATED', details: ['invalid or expired token'] });
  }
  if (!ACCESS[prefix].includes(req.user.role)) {
    return res.status(403).json({ error: 'FORBIDDEN', details: [`role ${req.user.role} cannot access ${prefix}`] });
  }
  next();
}
app.use(authorize);

// ---------- 4. protocol translation: gRPC -> HTTP/JSON ----------
app.get('/telemetry/:patientId/latest', (req, res) => {
  grpcClient.GetLatestVitals({ patient_id: req.params.patientId },
    { deadline: new Date(Date.now() + 2000) },
    (err, v) => {
      if (!err) return res.json(v);
      if (err.code === grpc.status.NOT_FOUND) return res.status(404).json({ error: 'NO_DATA' });
      res.status(503).json({ error: 'TELEMETRY_UNAVAILABLE' });
    });
});

// ---------- 5. routing: reverse proxy by path prefix ----------
// IMPORTANT: no express.json() before the proxies, it would consume the request body.
const proxy = (prefix, target, rewrite = true) => createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: prefix,
  ...(rewrite ? { pathRewrite: { [`^${prefix}`]: '' } } : {}),
});

app.use(proxy('/rest', T.rest));                 // /rest/api/v1/slots        -> :8002/api/v1/slots
app.use(proxy('/soap', T.soap));                 // /soap/ehr                 -> :8001/ehr
app.use(proxy('/graphql', T.gql, false));        // /graphql                  -> :8003/graphql
app.use(proxy('/orchestrator', T.orch));         // /orchestrator/workflows/x -> :8004/workflows/x

app.use((_req, res) => res.status(404).json({ error: 'NO_ROUTE' }));

app.listen(PORT, () => console.log(`Gateway on :${PORT}  (auth ${AUTH_REQUIRED ? 'ON' : 'OFF'})`));