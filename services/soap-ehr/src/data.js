// In-memory data for the simulated CNAM-like insurance / EHR system.
// Nomenclature and rates are INVENTED for the project (simulation only).

// Medical acts: code -> label + reimbursement rate (%)
export const ACTES = {
  C:   { libelle: 'Consultation generale',     taux: 80 },
  CS:  { libelle: 'Consultation specialiste',  taux: 80 },
  URG: { libelle: 'Consultation urgence',      taux: 80 },
  B:   { libelle: 'Biologie (laboratoire)',    taux: 50 },
  Z:   { libelle: 'Radiologie',                taux: 50 },
};

// Insurance records, keyed by the shared patient IDs (same as the REST service).
// Amounts in TND (3 decimals = millimes).
export const insured = {
  P001: { numeroCnam: 'CNAM-10000001', regime: 'CNSS',  active: true,  plafondAnnuel: 2000, plafondRestant: 1500 },
  P002: { numeroCnam: 'CNAM-10000002', regime: 'CNRPS', active: true,  plafondAnnuel: 2000, plafondRestant: 1800 },
  P003: { numeroCnam: 'CNAM-10000003', regime: 'CNSS',  active: true,  plafondAnnuel: 2000, plafondRestant: 300 },
  P004: { numeroCnam: 'CNAM-10000004', regime: 'CNSS',  active: false, plafondAnnuel: 2000, plafondRestant: 0 },   // rights expired
  P005: { numeroCnam: 'CNAM-10000005', regime: 'CNRPS', active: true,  plafondAnnuel: 2000, plafondRestant: 950 },
};

// Certified care sheets (feuilles de soins), filled by emettreFeuilleDeSoins
export const sheets = [];