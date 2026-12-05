import { useEffect, useState } from 'react';
import { graphql } from '../api.js';

const BRIEFS_QUERY = `
  query Briefs($status: String) {
    emergencyBriefs(status: $status) {
      id createdAt status coverageOk reimbursementRate appointmentId ambulanceDispatchId
      patient { id fullName age pathology treatment { drug dosage } }
      alert { type severity message }
    }
  }`;
const ACK_MUTATION = `mutation Ack($id: ID!) { acknowledgeBrief(id: $id) { id status } }`;

export default function DoctorBriefs() {
  const [status, setStatus] = useState('OPEN');
  const [briefs, setBriefs] = useState([]);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Load now, then refresh every 5 s; the returned function stops the timer when we leave the page
  useEffect(() => {
    const load = () => graphql(BRIEFS_QUERY, { status: status || null })
      .then(d => { setBriefs(d.emergencyBriefs); setError(null); })
      .catch(err => setError(err.message));
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [status, reloadKey]);

  async function acknowledge(id) {
    try { await graphql(ACK_MUTATION, { id }); setReloadKey(k => k + 1); }
    catch (err) { setError(err.message); }
  }

  return (
    <>
      <div className="row spread">
        <h2>Emergency briefs</h2>
        <label>Show
          <select value={status} onChange={e => setStatus(e.target.value)}>
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="">All</option>
          </select>
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      {briefs.length === 0 && <p className="muted">No briefs. They appear here automatically after an emergency.</p>}

      {briefs.map(b => (
        <article key={b.id} className={`card brief ${b.alert.severity}`}>
          <div className="row spread">
            <h3><span className={`badge ${b.alert.severity}`}>{b.alert.severity}</span> {b.alert.type}: {b.patient.fullName}</h3>
            {b.status === 'OPEN'
              ? <button onClick={() => acknowledge(b.id)}>Acknowledge</button>
              : <span className="muted">Acknowledged</span>}
          </div>
          <p>{b.alert.message} · {new Date(b.createdAt).toLocaleString()}</p>
          <p className="muted">{b.patient.id} · {b.patient.age} y · {b.patient.pathology} · treatment:{' '}
            {b.patient.treatment.map(t => `${t.drug} ${t.dosage}`).join(', ')}</p>
          <ul className="facts">
            <li>Insurance: {b.coverageOk ? `covered (${b.reimbursementRate}%)` : <strong>NOT covered / unknown</strong>}</li>
            <li>Urgent appointment: {b.appointmentId ? 'booked' : 'not booked'}</li>
            <li>Ambulance: {b.ambulanceDispatchId ? 'dispatched' : 'none'}</li>
          </ul>
        </article>
      ))}
    </>
  );
}