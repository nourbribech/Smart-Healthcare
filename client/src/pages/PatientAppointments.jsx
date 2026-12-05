import { useEffect, useState } from 'react';
import { rest } from '../api.js';
import { useSession } from '../session.jsx';

const fmt = iso => new Date(iso).toLocaleString();   // UTC from the server -> local time for humans

export default function PatientAppointments() {
  const { session } = useSession();
  const [appointments, setAppointments] = useState([]);
  const [slots, setSlots] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);   // bump it to force a reload

  // Runs after the first render, and again whenever one of the values in [...] changes
  useEffect(() => {
    let cancelled = false;   // ignore answers that arrive after the user changed the filter again
    Promise.all([
      rest(`/appointments?patientId=${session.patientId}`),
      rest(`/slots${doctorId ? `?doctorId=${doctorId}` : ''}`),
    ])
      .then(([a, s]) => { if (!cancelled) { setAppointments(a); setSlots(s); setError(null); } })
      .catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [session.patientId, doctorId, reloadKey]);

  // Wrap an action: run it, show a message, reload the lists
  async function act(fn, success) {
    try { await fn(); setMessage(success); setError(null); setSelectedSlot(null); setReloadKey(k => k + 1); }
    catch (err) { setError(err.message); setMessage(null); }
  }

  const book = () => act(
    () => rest('/appointments', { method: 'POST',
      body: { patientId: session.patientId, slotId: selectedSlot, reason, type: 'STANDARD' } }),
    'Appointment booked.');
  const cancel = id => act(() => rest(`/appointments/${id}`, { method: 'DELETE' }), 'Appointment cancelled.');
  const reschedule = id => act(
    () => rest(`/appointments/${id}`, { method: 'PUT', body: { slotId: selectedSlot } }),
    'Appointment moved.');

  return (
    <>
      <h2>My appointments</h2>
      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}

      <table>
        <thead><tr><th>When</th><th>Doctor</th><th>Type</th><th>Reason</th><th></th></tr></thead>
        <tbody>
          {appointments.length === 0 && <tr><td colSpan="5" className="muted">No appointments yet.</td></tr>}
          {appointments.map(a => (
            <tr key={a.id}>
              <td>{fmt(a.start)}</td><td>{a.doctorId}</td><td>{a.type}</td><td>{a.reason}</td>
              <td className="actions">
                <button disabled={!selectedSlot} onClick={() => reschedule(a.id)}
                        title="Select a free slot below first">Move to selected slot</button>
                <button className="danger" onClick={() => cancel(a.id)}>Cancel</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Free slots</h3>
      <div className="row">
        <label>Doctor
          <select value={doctorId} onChange={e => setDoctorId(e.target.value)}>
            <option value="">All</option>
            <option value="D01">D01 (cardiology)</option>
            <option value="D02">D02 (pneumology)</option>
            <option value="D03">D03 (emergency)</option>
          </select>
        </label>
        <label>Reason
          <input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Check-up" />
        </label>
        <button disabled={!selectedSlot} onClick={book}>Book selected slot</button>
      </div>
      <div className="slots">
        {slots.map(s => (
          <button key={s.id} className={`slot ${selectedSlot === s.id ? 'selected' : ''}`}
                  onClick={() => setSelectedSlot(s.id)}>
            {fmt(s.start)}<br /><small>{s.doctorId}{s.emergency ? ' · emergency' : ''}</small>
          </button>
        ))}
      </div>
    </>
  );
}