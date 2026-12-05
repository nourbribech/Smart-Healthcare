import { useEffect, useState } from 'react';
import { rest } from '../api.js';
import { useSession } from '../session.jsx';

export default function PatientProfile() {
  const { session } = useSession();
  const [patient, setPatient] = useState(null);
  const [form, setForm] = useState({ phone: '', email: '', address: '' });
  const [prescriptions, setPrescriptions] = useState([]);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([rest(`/patients/${session.patientId}`), rest(`/patients/${session.patientId}/prescriptions`)])
      .then(([p, rx]) => {
        setPatient(p);
        setForm({ phone: p.phone ?? '', email: p.email ?? '', address: p.address ?? '' });
        setPrescriptions(rx);
      })
      .catch(err => setError(err.message));
  }, [session.patientId]);

  async function save(e) {
    e.preventDefault();
    try {
      const updated = await rest(`/patients/${session.patientId}`, { method: 'PATCH', body: form });
      setPatient(updated); setMessage('Profile saved.'); setError(null);
    } catch (err) { setError(err.message); setMessage(null); }
  }

  // one handler for every field: copy the form, change the field that was typed in
  const field = name => ({ value: form[name], onChange: e => setForm({ ...form, [name]: e.target.value }) });

  if (error && !patient) return <p className="error">{error}</p>;
  if (!patient) return <p className="muted">Loading…</p>;

  return (
    <>
      <h2>{patient.name}</h2>
      <p className="muted">{patient.id} · born {patient.dateOfBirth} · {patient.ward}</p>
      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}

      <form onSubmit={save} className="card stack narrow-form">
        <h3>Contact details</h3>
        <label>Phone <input {...field('phone')} /></label>
        <label>Email <input type="email" {...field('email')} /></label>
        <label>Address <input {...field('address')} /></label>
        <button>Save</button>
      </form>

      <h3>Prescriptions</h3>
      <table>
        <thead><tr><th>Medication</th><th>Dosage</th><th>Instructions</th><th>Issued</th><th>By</th></tr></thead>
        <tbody>
          {prescriptions.map(rx => (
            <tr key={rx.id}>
              <td>{rx.medication}</td><td>{rx.dosage}</td><td>{rx.instructions}</td>
              <td>{new Date(rx.issuedAt).toLocaleDateString()}</td><td>{rx.doctorId}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}