// Which doctors to offer for a health problem. Fixed, readable rules - a booking aid, not a diagnosis.

/** What each speciality looks after, shown on the doctor's card. */
export const TREATS = {
  'General Medicine': 'Fever, infections, stomach, aches and general check-ups',
  Cardiology: 'Heart, chest discomfort and blood pressure',
  Diabetology: 'Diabetes and blood sugar',
};

// Specialities are listed best match first.
export const ISSUES = [
  { key: 'fever', label: 'Fever, cold or cough', icon: 'thermometer', specialties: ['General Medicine'] },
  { key: 'stomach', label: 'Stomach or digestion problem', icon: 'fast-food', specialties: ['General Medicine'] },
  { key: 'pain', label: 'Headache, body or joint pain', icon: 'body', specialties: ['General Medicine'] },
  { key: 'heart', label: 'Chest discomfort or fast heartbeat', icon: 'heart', specialties: ['Cardiology', 'General Medicine'], caution: true },
  { key: 'breath', label: 'Breathless on walking or climbing', icon: 'cloud', specialties: ['Cardiology', 'General Medicine'], caution: true },
  { key: 'bp', label: 'High blood pressure', icon: 'pulse', specialties: ['Cardiology', 'General Medicine'] },
  { key: 'sugar', label: 'Diabetes or blood sugar', icon: 'water', specialties: ['Diabetology', 'General Medicine'] },
  { key: 'checkup', label: 'General check-up or not sure', icon: 'help-circle', specialties: ['General Medicine', 'Cardiology', 'Diabetology'] },
];

const EMERGENCY_SPECIALTIES = {
  chest_pain: ['Cardiology', 'General Medicine'],
  breathing: ['General Medicine', 'Cardiology'],
  diabetic: ['Diabetology', 'General Medicine'],
};
export const emergencySpecialties = (reason) => EMERGENCY_SPECIALTIES[reason] ?? ['General Medicine'];

/** Doctors with one of the specialities, in the order of the list. */
export const suggest = (doctors, specialties) => specialties.flatMap((s) => doctors.filter((d) => d.specialty === s));
