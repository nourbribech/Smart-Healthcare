import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parse } from 'yaml';
import swaggerUi from 'swagger-ui-express';
import { patients, slots, appointments, prescriptions, dispatches } from './data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8002;

const app = express();
app.use(cors());          // allow the browser client (another port) to call us
app.use(express.json());  // parse JSON request bodies into req.body

// Liveness probe, outside /api/v1 on purpose
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

const api = express.Router();

// ---------- Patients ----------
api.get('/patients/:id', (req, res) => {
  const p = patients.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'PATIENT_NOT_FOUND' });
  res.json(p);
});

api.patch('/patients/:id', (req, res) => {
  const p = patients.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'PATIENT_NOT_FOUND' });
  const allowed = ['phone', 'email', 'address']; // never let clients change id/name freely
  for (const k of allowed) if (k in req.body) p[k] = req.body[k];
  res.json(p);
});

api.get('/patients/:id/prescriptions', (req, res) =>
  res.json(prescriptions.filter(p => p.patientId === req.params.id)));

// ---------- Slots ----------
api.get('/slots', (req, res) => {
  const { doctorId, date } = req.query;
  res.json(slots.filter(s => s.free &&
    (!doctorId || s.doctorId === doctorId) &&
    (!date || s.start.startsWith(date))));
});

// ---------- Appointments ----------
api.post('/appointments', (req, res) => {
  const { patientId, slotId, reason, type = 'STANDARD' } = req.body;

  // 1. validate the body -> 400
  const details = [];
  if (!patientId) details.push('patientId is required');
  if (!['STANDARD', 'URGENCE'].includes(type)) details.push('type must be STANDARD or URGENCE');
  if (type === 'STANDARD' && !slotId) details.push('slotId is required for STANDARD appointments');
  if (details.length) return res.status(400).json({ error: 'VALIDATION', details });

  // 2. patient must exist -> 404
  if (!patients.some(p => p.id === patientId)) return res.status(404).json({ error: 'PATIENT_NOT_FOUND' });

  // 3. pick the slot
  const slot = type === 'URGENCE'
    ? slots.find(s => s.free && s.emergency) // slots are sorted, so this is the earliest one
    : slots.find(s => s.id === slotId);

  // 4. slot must exist -> 404 ; 5. slot must be free -> 409
  if (!slot) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
  if (!slot.free) return res.status(409).json({ error: 'SLOT_TAKEN' });

  // 6. reserve and create
  slot.free = false;
  const appt = {
    id: randomUUID(), patientId, slotId: slot.id, doctorId: slot.doctorId,
    start: slot.start, type, reason, status: 'CONFIRMED',
  };
  appointments.push(appt);
  res.status(201).location(`/api/v1/appointments/${appt.id}`).json(appt); // backticks!
});

api.get('/appointments', (req, res) => {
  const { patientId } = req.query;
  res.json(appointments.filter(a => !patientId || a.patientId === patientId));
});

api.get('/appointments/:id', (req, res) => {
  const a = appointments.find(x => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'APPOINTMENT_NOT_FOUND' });
  res.json(a);
});

// Re-schedule: move an appointment to another slot
api.put('/appointments/:id', (req, res) => {
  const { slotId, reason } = req.body;
  if (!slotId) return res.status(400).json({ error: 'VALIDATION', details: ['slotId is required'] });

  const a = appointments.find(x => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'APPOINTMENT_NOT_FOUND' });

  const newSlot = slots.find(s => s.id === slotId);
  if (!newSlot) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });

  if (newSlot.id !== a.slotId) {                 // moving to the same slot = nothing to swap
    if (!newSlot.free) return res.status(409).json({ error: 'SLOT_TAKEN' });
    const oldSlot = slots.find(s => s.id === a.slotId);
    if (oldSlot) oldSlot.free = true;            // release the old slot
    newSlot.free = false;                        // take the new one
    a.slotId = newSlot.id;
    a.doctorId = newSlot.doctorId;
    a.start = newSlot.start;
  }
  if (reason !== undefined) a.reason = reason;
  res.json(a);
});

api.delete('/appointments/:id', (req, res) => {
  const i = appointments.findIndex(a => a.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'APPOINTMENT_NOT_FOUND' });
  const [a] = appointments.splice(i, 1);
  const s = slots.find(x => x.id === a.slotId);
  if (s) s.free = true;                          // give the slot back
  res.status(204).end();
});

// ---------- Emergency ----------
api.post('/ambulance-dispatches', (req, res) => {
  const { patientId, location, priority = 'HIGH' } = req.body;
  if (!patientId) return res.status(400).json({ error: 'VALIDATION', details: ['patientId is required'] });
  const d = { id: randomUUID(), patientId, location, priority, status: 'DISPATCHED', eta: '12 min' };
  dispatches.push(d);
  res.status(201).json(d);
});

app.use('/api/v1', api);

// ---------- Contract served as interactive docs ----------
const spec = parse(fs.readFileSync(path.resolve(__dirname, '../../../contracts/openapi.yaml'), 'utf8'));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(spec));

app.listen(PORT, () => console.log(`REST portal on :${PORT}  (docs: http://localhost:${PORT}/docs)`));