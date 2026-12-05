import { useState } from 'react';
import { checkCoverage, PATIENT_IDS } from '../api.js';

const ACTES = { C: 'General consultation', CS: 'Specialist consultation', URG: 'Emergency', B: 'Laboratory', Z: 'Radiology' };

export default function InsuranceCheck() {
  const [patientId, setPatientId] = useState('P001');
  const [codeActe, setCodeActe] = useState('C');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [showXml, setShowXml] = useState(false);

  async function submit(e) {
    e.preventDefault();
    try { setResult(await checkCoverage(patientId, codeActe)); setError(null); }
    catch (err) { setError(err.message); setResult(null); }
  }

  return (
    <>
      <h2>Insurance check <small className="muted">(SOAP)</small></h2>
      <form onSubmit={submit} className="row">
        <label>Patient
          <select value={patientId} onChange={e => setPatientId(e.target.value)}>
            {PATIENT_IDS.map(id => <option key={id}>{id}</option>)}
          </select>
        </label>
        <label>Medical act
          <select value={codeActe} onChange={e => setCodeActe(e.target.value)}>
            {Object.entries(ACTES).map(([code, label]) => <option key={code} value={code}>{code}: {label}</option>)}
          </select>
        </label>
        <button>Check coverage</button>
      </form>
      {error && <p className="error">{error}</p>}

      {result && (
        <section className="card">
          {result.fault
            ? <p className="error">SOAP Fault: {result.fault}</p>
            : <>
                <h3 className={result.droitsOuverts ? 'ok' : 'error'}>{result.message}</h3>
                <p>Reimbursement rate: <strong>{result.tauxRemboursement}%</strong> ·
                   Remaining annual ceiling: <strong>{result.plafondRestant} TND</strong></p>
              </>}
          <button className="link" onClick={() => setShowXml(!showXml)}>
            {showXml ? 'Hide' : 'Show'} the raw SOAP messages
          </button>
          {showXml && (
            <div className="split">
              <div><h4>Request</h4><pre>{result.requestXml}</pre></div>
              <div><h4>Response</h4><pre>{result.responseXml}</pre></div>
            </div>
          )}
        </section>
      )}
    </>
  );
}