// Small SOAP client: this is exactly how the orchestrator will call the service.
// Run with:  node test-client.js   (while the server is running)
import soap from 'soap';

const url = 'http://localhost:8001/ehr?wsdl';
// 'endpoint' overrides the address written in the WSDL (needed later in Docker)
const client = await soap.createClientAsync(url, { endpoint: 'http://localhost:8001/ehr' });

async function call(op, args) {
  try {
    const [result] = await client[`${op}Async`](args);
    console.log(`\n${op}`, JSON.stringify(args), '\n ->', result);
  } catch (err) {
    // node-soap puts the parsed <Fault> in err.root.Envelope.Body.Fault
    const f = err.root?.Envelope?.Body?.Fault;
    console.log(`\n${op}`, JSON.stringify(args), '\n -> FAULT', f ? `${f.faultcode} ${f.detail}: ${f.faultstring}` : err.message);
  }
}

await call('verifierDroitsCNAM', { patientId: 'P001', codeActe: 'CS' });
await call('verifierDroitsCNAM', { patientId: 'P004', codeActe: 'URG' });   // rights expired
await call('verifierDroitsCNAM', { patientId: 'P999', codeActe: 'C' });     // unknown patient
await call('emettreFeuilleDeSoins', { patientId: 'P001', codeActe: 'CS', medecinId: 'D01', montant: 60 });
await call('emettreFeuilleDeSoins', { patientId: 'P004', codeActe: 'URG', medecinId: 'D03', montant: 80 });
await call('consulterHistorique', { patientId: 'P001' });
await call('comparerGaranties', { codeActeA: 'CS', codeActeB: 'Z' });