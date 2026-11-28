// In-memory "database" for the REST portal.
// Everything here lives in RAM: it is rebuilt every time the server starts.
// IDs follow the shared test data (guide section 4.4) so every service agrees.

export const patients = [
  { id: 'P001', name: 'Amine Ben Salah', dateOfBirth: '1959-03-12', ward: 'Cardiologie',    pathology: 'Heart failure',   phone: '+216 20 111 001', email: 'amine.bensalah@example.com', address: '12 Rue de Marseille, Tunis' },
  { id: 'P002', name: 'Sarra Trabelsi',  dateOfBirth: '1972-07-04', ward: 'Pneumologie',    pathology: 'COPD',            phone: '+216 20 111 002', email: 'sarra.trabelsi@example.com',  address: '5 Avenue Habib Bourguiba, Sfax' },
  { id: 'P003', name: 'Youssef Gharbi',  dateOfBirth: '1954-11-20', ward: 'Cardiologie',    pathology: 'Arrhythmia',      phone: '+216 20 111 003', email: 'youssef.gharbi@example.com',  address: '8 Rue Ibn Khaldoun, Sousse' },
  { id: 'P004', name: 'Ines Mansour',    dateOfBirth: '1991-02-15', ward: 'Endocrinologie', pathology: 'Diabetes',        phone: '+216 20 111 004', email: 'ines.mansour@example.com',    address: '21 Rue de Carthage, Ariana' },
  { id: 'P005', name: 'Karim Jaziri',    dateOfBirth: '1946-09-30', ward: 'Geriatrie',      pathology: 'Post-op, fall risk', phone: '+216 20 111 005', email: 'karim.jaziri@example.com', address: '3 Rue Farhat Hached, Bizerte' },
];

export const doctors = [
  { id: 'D01', name: 'Dr. Leila Haddad', specialty: 'Cardiologie' },
  { id: 'D02', name: 'Dr. Sami Khelifi', specialty: 'Pneumologie' },
  { id: 'D03', name: 'Dr. Nadia Bouzid', specialty: 'Urgences' }, // emergency physician
];

// ---- Slots: generated relative to "today" so there are always future slots ----
// 3 days x 6 hours = 18 slots. The doctor rotates D01 -> D02 -> D03.
// Slots belonging to D03 (emergency physician) are flagged emergency: true.
const HOURS = [9, 10, 11, 14, 15, 16];
const SLOT_MINUTES = 30;

function generateSlots() {
  const now = new Date();
  const list = [];
  let n = 0;
  for (let day = 1; day <= 3; day++) {
    for (const hour of HOURS) {
      // Date.UTC keeps times in UTC, so ISO strings look like 2026-11-28T09:00:00.000Z
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, hour));
      const end = new Date(start.getTime() + SLOT_MINUTES * 60 * 1000);
      const doctor = doctors[n % doctors.length];
      list.push({
        doctorId: doctor.id,
        start: start.toISOString(),
        end: end.toISOString(),
        free: true,
        emergency: doctor.id === 'D03',
      });
      n++;
    }
  }
  // Sort by start time, THEN number them: S001 is always the earliest slot.
  // This makes "first free emergency slot" = "earliest free emergency slot".
  list.sort((a, b) => a.start.localeCompare(b.start));
  return list.map((s, i) => ({ id: `S${String(i + 1).padStart(3, '0')}`, ...s }));
}

export const slots = generateSlots();

export const appointments = []; // filled by POST /appointments

export const prescriptions = [
  { id: 'RX001', patientId: 'P001', doctorId: 'D01', medication: 'Bisoprolol', dosage: '5 mg',  instructions: '1 tablet every morning',      issuedAt: '2026-10-02T10:00:00.000Z' },
  { id: 'RX002', patientId: 'P001', doctorId: 'D01', medication: 'Furosemide', dosage: '40 mg', instructions: '1 tablet daily, with food',   issuedAt: '2026-10-02T10:00:00.000Z' },
  { id: 'RX003', patientId: 'P002', doctorId: 'D02', medication: 'Tiotropium', dosage: '18 µg', instructions: '1 inhalation daily',          issuedAt: '2026-09-15T09:30:00.000Z' },
  { id: 'RX004', patientId: 'P003', doctorId: 'D01', medication: 'Amiodarone', dosage: '200 mg', instructions: '1 tablet daily',             issuedAt: '2026-08-20T14:00:00.000Z' },
  { id: 'RX005', patientId: 'P004', doctorId: 'D03', medication: 'Metformin',  dosage: '850 mg', instructions: '1 tablet twice a day',       issuedAt: '2026-11-01T11:00:00.000Z' },
];

export const dispatches = []; // filled by POST /ambulance-dispatches