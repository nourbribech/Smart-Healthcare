import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import soap from 'soap';
import { ACTES, insured, sheets } from './data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8001;
const wsdl = fs.readFileSync(path.resolve(__dirname, '../../../contracts/ehr.wsdl'), 'utf8');

// ---------- helpers ----------

// Throwing this object makes node-soap answer with a SOAP 1.1 <Fault> (HTTP 500)
function fault(code, message, who = 'soap:Client') {
  // statusCode is read by node-soap for the HTTP status, then removed from the XML
  return { Fault: { faultcode: who, faultstring: message, detail: code, statusCode: 500 } };
}

function getInsured(patientId) {
  const p = insured[patientId];
  if (!p) throw fault('PATIENT_NOT_FOUND', `Unknown patient ${patientId}`);
  return p;
}

function getActe(codeActe) {
  const a = ACTES[codeActe];
  if (!a) throw fault('ACT_NOT_FOUND', `Unknown medical act ${codeActe}`);
  return a;
}

const round3 = n => Math.round(n * 1000) / 1000; // TND has 3 decimals (millimes)

// ---------- the service: nesting MUST mirror the WSDL ----------
// <service name="EhrService"> -> <port name="EhrPort"> -> <operation name="...">
const service = {
  EhrService: {
    EhrPort: {

      verifierDroitsCNAM({ patientId, codeActe }) {
        const p = getInsured(patientId);
        const acte = getActe(codeActe);
        return {
          droitsOuverts: p.active,
          tauxRemboursement: p.active ? acte.taux : 0,
          plafondRestant: p.plafondRestant,
          message: p.active ? 'Droits ouverts' : 'Droits expires',
        };
      },

      emettreFeuilleDeSoins({ patientId, codeActe, medecinId, montant }) {
        const amount = Number(montant);            // XML values arrive as text
        if (!medecinId || !(amount > 0)) throw fault('VALIDATION', 'medecinId and a positive montant are required');
        const p = getInsured(patientId);
        const acte = getActe(codeActe);
        if (!p.active) throw fault('RIGHTS_EXPIRED', `Insurance rights expired for ${patientId}`);

        // Reimburse the rate, but never more than what is left of the annual ceiling
        const montantRembourse = round3(Math.min(amount * acte.taux / 100, p.plafondRestant));
        p.plafondRestant = round3(p.plafondRestant - montantRembourse);

        const numeroFeuille = 'FS-' + randomUUID().slice(0, 8).toUpperCase();
        const dateEmission = new Date().toISOString();
        // "Certification": SHA-256 fingerprint of the sheet's content
        const signature = createHash('sha256')
          .update([numeroFeuille, patientId, codeActe, medecinId, amount, montantRembourse, dateEmission].join('|'))
          .digest('hex');

        sheets.push({ numeroFeuille, patientId, codeActe, medecinId, montant: amount,
                      montantRembourse, dateEmission, signature });
        return { numeroFeuille, montantRembourse, dateEmission, signature };
      },

      consulterHistorique({ patientId }) {
        getInsured(patientId);                       // fault if unknown
        return { feuille: sheets.filter(s => s.patientId === patientId) };
      },

      comparerGaranties({ codeActeA, codeActeB }) {
        const a = getActe(codeActeA);
        const b = getActe(codeActeB);
        return {
          garantieA: { codeActe: codeActeA, libelle: a.libelle, tauxRemboursement: a.taux },
          garantieB: { codeActe: codeActeB, libelle: b.libelle, tauxRemboursement: b.taux },
          differenceTaux: a.taux - b.taux,
        };
      },

    },
  },
};

// ---------- HTTP server ----------
// node-soap intercepts requests to /ehr (and /ehr?wsdl); everything else reaches this handler.
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok' }));
  }
  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, () => {
  soap.listen(server, { path: '/ehr', services: service, xml: wsdl });
  console.log(`SOAP EHR on :${PORT}/ehr  (WSDL: http://localhost:${PORT}/ehr?wsdl)`);
});