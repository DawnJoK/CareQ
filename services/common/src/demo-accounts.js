// FICTIONAL demo accounts for local development and the hackathon demo ONLY.
// Seeded when SEED_DEMO_ACCOUNTS is not "false". Never seed these in a real deployment.
export const DEMO_PATIENTS = [
  { id: 1, cardNumber: 'CQ-1001', pin: '482913' },
  { id: 2, cardNumber: 'CQ-1002', pin: '715204' },
  { id: 3, cardNumber: 'CQ-1003', pin: '390168' },
  { id: 4, cardNumber: 'CQ-1004', pin: '624057' },
  { id: 5, cardNumber: 'CQ-1005', pin: '851432' },
];

export const DEMO_STAFF = [
  { code: 'dr.rao', name: 'Dr. Anita Rao', role: 'doctor', doctorId: 1, doctorIds: [1], password: 'Rao#Clinic-91' },
  { code: 'dr.nair', name: 'Dr. Vikram Nair', role: 'doctor', doctorId: 2, doctorIds: [2], password: 'Nair#Clinic-52' },
  { code: 'dr.iyer', name: 'Dr. Meera Iyer', role: 'doctor', doctorId: 3, doctorIds: [3], password: 'Iyer#Clinic-73' },
  { code: 'nurse.joy', name: 'Nurse Joy Thomas', role: 'nurse', doctorId: null, doctorIds: [1, 2], // assigned to Dr. Rao and Dr. Nair
    password: 'Joy#Ward-4417' },
  { code: 'nurse.dev', name: 'Nurse Dev Kumar', role: 'nurse', doctorId: null, doctorIds: [3], // assigned to Dr. Iyer only
    password: 'Dev#Ward-2085' },
];
