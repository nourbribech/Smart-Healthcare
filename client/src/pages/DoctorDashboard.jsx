import { useEffect, useState } from 'react';
import { graphql } from '../api.js';

const PATIENTS_QUERY = `
  query Patients($ward: String, $risk: RiskLevel) {
    patients(ward: $ward, risk: $risk) { id fullName age ward pathology risk }
  }`;

// ONE request for everything the patient card needs (instead of several REST calls)
const DOSSIER_QUERY = `
  query Dossier($id: ID!) {
    patient(id: $id) {
      id fullName age ward pathology risk
      vitals(last: 5) { heartRate spo2 systolic diastolic timestamp live }
      alerts { id type severity message timestamp acknowledged }
      treatment { drug dosage frequency }
      appointments { start doctorId type status }
    }
  }`;

const fmt = iso => new Date(iso).toLocaleString();

export default function DoctorDashboard() {
  const [ward, setWard] = useState('');
  const [risk, setRisk] = useState('');
  const [patients, setPatients] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [dossier, setDossier] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    graphql(PATIENTS_QUERY, { ward: ward || null, risk: risk || null })
      .then(d => { setPatients(d.patients); setError(null); })
      .catch(err => setError(err.message));
  }, [ward, risk]);

  async function openDossier(id) {
    setSelectedId(id);
    try { setDossier((await graphql(DOSSIER_QUERY, { id })).patient); setError(null); }
    catch (err) { setError(err.message); }
  }

  return (
    <>
      <h2>Medical dashboard</h2>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <label>Ward
          <select value={ward} onChange={e => setWard(e.target.value)}>
            <option value="">All</option>
            {['Cardiologie', 'Pneumologie', 'Endocrinologie', 'Geriatrie'].map(w => <option key={w}>{w}</option>)}
          </select>
        </label>
        <label>Risk
          <select value={risk} onChange={e => setRisk(e.target.value)}>
            <option value="">All</option>
            {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map(r => <option key={r}>{r}</option>)}
          </select>
        </label>
      </div>

      <div className="split">
        <table>
          <thead><tr><th>Patient</th><th>Ward</th><th>Pathology</th><th>Risk</th></tr></thead>
          <tbody>
            {patients.map(p => (
              <tr key={p.id} className={`clickable ${p.id === selectedId ? 'selected' : ''}`}
                  onClick={() => openDossier(p.id)}>
                <td>{p.fullName}<br /><small className="muted">{p.id} · {p.age} y</small></td>
                <td>{p.ward}</td><td>{p.pathology}</td>
                <td><span className={`badge ${p.risk}`}>{p.risk}</span></td>
              </tr>
            ))}
          </tbody>
        </table>

        {dossier ? (
          <section className="card">
            <div className="row spread">
              <h3>{dossier.fullName}</h3>
              <button onClick={() => openDossier(dossier.id)}>Refresh</button>
            </div>
            <p className="muted">{dossier.age} y · {dossier.ward} · {dossier.pathology} ·{' '}
              <span className={`badge ${dossier.risk}`}>{dossier.risk}</span></p>

            <h4>Vitals</h4>
            <table>
              <thead><tr><th>Time</th><th>HR</th><th>SpO2</th><th>BP</th><th></th></tr></thead>
              <tbody>
                {dossier.vitals.map(v => (
                  <tr key={v.timestamp}>
                    <td>{fmt(v.timestamp)}</td><td>{v.heartRate}</td><td>{v.spo2}%</td>
                    <td>{v.systolic}/{v.diastolic}</td>
                    <td>{v.live && <span className="badge live">live</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h4>Alerts</h4>
            {dossier.alerts.length === 0 ? <p className="muted">None.</p> : (
              <ul>{dossier.alerts.map(a => (
                <li key={a.id}><span className={`badge ${a.severity}`}>{a.severity}</span> {a.type}: {a.message}
                  <small className="muted"> · {fmt(a.timestamp)}{a.acknowledged ? ' · acknowledged' : ''}</small></li>
              ))}</ul>
            )}

            <h4>Treatment</h4>
            <ul>{dossier.treatment.map(t => <li key={t.drug}>{t.drug} {t.dosage}, {t.frequency}</li>)}</ul>

            <h4>Appointments <small className="muted">(from the REST service)</small></h4>
            {dossier.appointments.length === 0 ? <p className="muted">None.</p> : (
              <ul>{dossier.appointments.map((a, i) => (
                <li key={i}>{fmt(a.start)} · {a.doctorId} · {a.type} · {a.status}</li>
              ))}</ul>
            )}
          </section>
        ) : <p className="muted">Select a patient to open their dossier.</p>}
      </div>
    </>
  );
}