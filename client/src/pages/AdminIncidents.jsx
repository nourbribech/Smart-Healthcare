import { useEffect, useState } from 'react';
import { getIncidents, subscribeIncidents, simulateAlert, getHealth, PATIENT_IDS } from '../api.js';

export default function AdminIncidents() {
  const [incidents, setIncidents] = useState([]);
  const [feed, setFeed] = useState('connecting');
  const [health, setHealth] = useState(null);
  const [alert, setAlert] = useState({ patient_id: 'P001', severity: 'CRITICAL', type: 'TACHYCARDIA', message: 'Heart rate 165 bpm' });
  const [error, setError] = useState(null);

  useEffect(() => {
    getIncidents().then(setIncidents).catch(err => setError(err.message));
    // Each SSE message is a new or updated incident: replace it if we have it, else add it on top
    const unsubscribe = subscribeIncidents(inc => {
      setIncidents(list => list.some(i => i.id === inc.id)
        ? list.map(i => (i.id === inc.id ? inc : i))
        : [inc, ...list]);
    }, setFeed);
    return unsubscribe;   // close the connection when leaving the page
  }, []);

  useEffect(() => {
    const check = () => getHealth().then(setHealth).catch(() => setHealth(null));
    check();
    const timer = setInterval(check, 10000);
    return () => clearInterval(timer);
  }, []);

  async function simulate(e) {
    e.preventDefault();
    try { await simulateAlert(alert); setError(null); }
    catch (err) { setError(err.message); }
  }
  const field = name => ({ value: alert[name], onChange: e => setAlert({ ...alert, [name]: e.target.value }) });

  return (
    <>
      <div className="row spread">
        <h2>Live incidents</h2>
        <span className={`badge ${feed === 'live' ? 'live' : 'WARNING'}`}>feed: {feed}</span>
      </div>

      <div className="row">
        {health
          ? Object.entries(health.services).map(([name, up]) =>
              <span key={name} className={`badge ${up ? 'live' : 'CRITICAL'}`}>{name} {up ? 'up' : 'down'}</span>)
          : <span className="badge CRITICAL">gateway unreachable</span>}
      </div>

      <form onSubmit={simulate} className="row card">
        <strong>Simulate an alert</strong>
        <select {...field('patient_id')}>{PATIENT_IDS.map(id => <option key={id}>{id}</option>)}</select>
        <select {...field('severity')}>{['INFO', 'WARNING', 'CRITICAL'].map(s => <option key={s}>{s}</option>)}</select>
        <input {...field('type')} size="12" />
        <input {...field('message')} />
        <button>Send</button>
      </form>
      {error && <p className="error">{error}</p>}

      {incidents.length === 0 && <p className="muted">No incidents yet. Start a sensor in crisis or simulate an alert.</p>}
      {incidents.map(inc => (
        <article key={inc.id} className="card">
          <div className="row spread">
            <h3><span className={`badge ${inc.alert.severity}`}>{inc.alert.severity}</span>{' '}
              {inc.alert.patient_id} · {inc.alert.type}</h3>
            <span className={`badge status-${inc.status}`}>{inc.status}</span>
          </div>
          <p className="muted">{inc.alert.message} · started {new Date(inc.startedAt).toLocaleTimeString()}</p>
          <ol className="steps">
            {inc.steps.map((s, i) => (
              <li key={i} className={s.ok ? 'ok' : 'error'}>
                <span className="proto">{s.protocol}</span> {s.name}
                <small className="muted"> · {s.ms} ms</small>
                {!s.ok && <div><small>{s.error}</small></div>}
              </li>
            ))}
          </ol>
        </article>
      ))}
    </>
  );
}