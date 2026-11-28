// Seed data for the dashboard (same patient IDs as every other service).
// Medical content is fictional and for simulation only.

export const patients = [
  { id: 'P001', fullName: 'Amine Ben Salah', age: 67, ward: 'Cardiologie',    pathology: 'Heart failure',      risk: 'HIGH' },
  { id: 'P002', fullName: 'Sarra Trabelsi',  age: 54, ward: 'Pneumologie',    pathology: 'COPD',               risk: 'MEDIUM' },
  { id: 'P003', fullName: 'Youssef Gharbi',  age: 72, ward: 'Cardiologie',    pathology: 'Arrhythmia',         risk: 'HIGH' },
  { id: 'P004', fullName: 'Ines Mansour',    age: 35, ward: 'Endocrinologie', pathology: 'Diabetes',           risk: 'LOW' },
  { id: 'P005', fullName: 'Karim Jaziri',    age: 80, ward: 'Geriatrie',      pathology: 'Post-op, fall risk', risk: 'MEDIUM' },
];

// A short vitals history per patient: 3 readings, 1 hour apart, ending 1 hour ago
const hoursAgo = h => new Date(Date.now() - h * 3600_000).toISOString();
const base = {
  P001: [88, 95, 135, 85], P002: [80, 91, 128, 80], P003: [58, 96, 140, 88],
  P004: [72, 98, 118, 76], P005: [76, 95, 132, 82],
}; // [heartRate, spo2, systolic, diastolic]
export const vitals = Object.entries(base).flatMap(([patientId, [hr, spo2, sys, dia]]) =>
  [3, 2, 1].map((h, i) => ({
    patientId, heartRate: hr + i, spo2, systolic: sys - i, diastolic: dia,
    temperature: 36.8, timestamp: hoursAgo(h), live: false,
  })));

export const alerts = [
  { id: 'A-SEED-1', patientId: 'P002', type: 'HYPOXIA', severity: 'WARNING', message: 'SpO2 91%',
    timestamp: hoursAgo(2), acknowledged: true },
  { id: 'A-SEED-2', patientId: 'P003', type: 'BRADYCARDIA', severity: 'WARNING', message: 'Heart rate 45 bpm',
    timestamp: hoursAgo(5), acknowledged: false },
];

// Current treatment (consistent with the REST portal's prescriptions)
export const treatments = [
  { patientId: 'P001', drug: 'Bisoprolol', dosage: '5 mg',   frequency: 'Once daily (morning)' },
  { patientId: 'P001', drug: 'Furosemide', dosage: '40 mg',  frequency: 'Once daily' },
  { patientId: 'P002', drug: 'Tiotropium', dosage: '18 µg',  frequency: 'One inhalation daily' },
  { patientId: 'P003', drug: 'Amiodarone', dosage: '200 mg', frequency: 'Once daily' },
  { patientId: 'P004', drug: 'Metformin',  dosage: '850 mg', frequency: 'Twice daily' },
  { patientId: 'P005', drug: 'Paracetamol', dosage: '1 g',   frequency: 'Up to 3 times daily' },
];

// Emergency briefs, published by the orchestrator (newest first)
export const briefs = [];