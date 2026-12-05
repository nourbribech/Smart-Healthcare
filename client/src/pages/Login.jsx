import { useState } from 'react';
import { login, PATIENT_IDS } from '../api.js';
import { useSession } from '../session.jsx';

// FAKE login (as the assignment allows): pick a role, the gateway returns a signed JWT
export default function Login() {
  const { signIn } = useSession();
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('patient');
  const [patientId, setPatientId] = useState('P001');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();                 // stop the browser from reloading the page
    setBusy(true); setError(null);
    try {
      const pid = role === 'patient' ? patientId : undefined;
      const { token } = await login(username, role, pid);
      signIn({ token, username, role, patientId: pid });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="narrow">
      <h1>Smart Healthcare</h1>
      <p className="muted">Demo login: no password, choose a role.</p>
      <form onSubmit={submit} className="card stack">
        <label>Username
          <input value={username} onChange={e => setUsername(e.target.value)} required />
        </label>
        <label>Role
          <select value={role} onChange={e => setRole(e.target.value)}>
            <option value="patient">Patient</option>
            <option value="doctor">Doctor</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        {role === 'patient' && (
          <label>Patient
            <select value={patientId} onChange={e => setPatientId(e.target.value)}>
              {PATIENT_IDS.map(id => <option key={id}>{id}</option>)}
            </select>
          </label>
        )}
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {error && <p className="error">{error}</p>}
      </form>
    </main>
  );
}