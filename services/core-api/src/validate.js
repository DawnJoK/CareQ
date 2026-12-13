// Input validation for clinician-entered data (pure functions, unit-tested).
const num = (v, min, max, { int = false } = {}) => {
  if (v === undefined || v === null || v === '') return { value: null };
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) return { error: true };
  return { value: n };
};

const VITAL_RULES = {
  bpSystolic: [50, 260, true], bpDiastolic: [30, 160, true], pulse: [20, 220, true],
  spo2: [50, 100, true], tempC: [30, 45, false], weightKg: [1, 400, false],
};

export function checkVitals(body = {}) {
  const value = {};
  for (const [k, [min, max, int]] of Object.entries(VITAL_RULES)) {
    const r = num(body[k], min, max, { int });
    if (r.error) return { error: `${k} must be between ${min} and ${max}` };
    value[k] = r.value;
  }
  if (Object.values(value).every((v) => v === null)) return { error: 'Enter at least one measurement' };
  if ((value.bpSystolic === null) !== (value.bpDiastolic === null)) return { error: 'Enter both systolic and diastolic pressure' };
  if (value.bpSystolic !== null && value.bpDiastolic >= value.bpSystolic) return { error: 'Diastolic must be lower than systolic' };
  return { value };
}

export function checkNote(body = {}) {
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length < 3 || note.length > 2000) return { error: 'Note must be 3 to 2000 characters' };
  return { value: note };
}

export function checkPrescription(body = {}) {
  const medicine = String(body.medicine ?? '').trim();
  const dosage = String(body.dosage ?? '').trim();
  const pills = Number(body.pills);
  if (medicine.length < 2 || medicine.length > 80) return { error: 'Medicine name must be 2 to 80 characters' };
  if (dosage.length < 1 || dosage.length > 40) return { error: 'Dosage is required (max 40 characters)' };
  if (!Number.isInteger(pills) || pills < 1 || pills > 365) return { error: 'Pill count must be a whole number from 1 to 365' };
  const slots = { morning: !!body.morning, afternoon: !!body.afternoon, night: !!body.night };
  if (!slots.morning && !slots.afternoon && !slots.night) return { error: 'Choose at least one time of day' };
  return { value: { medicine, dosage, pills, withFood: body.withFood !== false, ...slots } };
}

/** Front-desk registration. Letters from any script are allowed (Malayalam and Hindi names included). */
export function checkNewPatient(body = {}) {
  const name = String(body.name ?? '').trim().split(' ').filter(Boolean).join(' ');
  if (name.length < 2 || name.length > 80 || !/^[\p{L}\p{M} .'-]+$/u.test(name)) return { error: 'Enter the full name (letters only, 2 to 80 characters)' };
  const age = num(body.age, 0, 120, { int: true });
  if (age.error || age.value === null) return { error: 'Age must be a whole number from 0 to 120' };
  const phone = String(body.phone ?? '').trim();
  if (phone && !/^\+?[0-9 -]{7,20}$/.test(phone)) return { error: 'Phone number can contain only digits, spaces, hyphens and a leading +' };
  return { value: { name, age: age.value, phone: phone || null } };
}

/** "Sara Thomas" -> "Sara T." (what other patients see in a shared queue). */
export function maskName(name = '') {
  const [first, ...rest] = String(name).trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
}

export const REASONS = ['rounds', 'break', 'meal', 'emergency', 'surgery', 'meeting', 'other'];

/** Doctor/nurse marks the doctor unavailable now (no startsAt) or at a scheduled time today. */
export function checkAvailability(body = {}, now = Date.now()) {
  if (!REASONS.includes(body.reason)) return { error: `reason must be one of: ${REASONS.join(', ')}` };
  const minutes = Number(body.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) return { error: 'Duration must be 1 to 480 minutes' };
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';
  let start = now;
  if (body.startsAt) {
    start = Date.parse(body.startsAt);
    if (Number.isNaN(start)) return { error: 'Invalid start time' };
    if (start < now - 60_000) return { error: 'Start time is in the past' };
    if (start > now + 12 * 3600_000) return { error: 'Can only schedule up to 12 hours ahead' };
  }
  return { value: { reason: body.reason, note: note || null, startsAt: new Date(start), endsAt: new Date(start + minutes * 60_000) } };
}

export function checkExtend(body = {}) {
  const m = Number(body.addMinutes);
  if (!Number.isInteger(m) || m < 1 || m > 240) return { error: 'Add 1 to 240 minutes' };
  return { value: m };
}

/**
 * Emergency reasons a patient may select when joining the queue. Each maps to a triage level:
 *   1 = immediate (potentially life-threatening), 2 = urgent. No free text, so every request is a recognised red flag.
 */
export const EMERGENCY_REASONS = {
  chest_pain: 1, breathing: 1, stroke: 1, unconscious: 1, bleeding: 1, allergy: 1,
  infant_fever: 2, injury: 2, pregnancy: 2, diabetic: 2,
};
export const MAX_EMERGENCIES_PER_DAY = 2;

export function checkEmergency(reason) {
  if (reason === undefined || reason === null || reason === '') return { value: null };
  if (typeof reason !== 'string' || !Object.hasOwn(EMERGENCY_REASONS, reason)) return { error: 'Choose one of the listed emergency reasons.' };
  return { value: { reason, level: EMERGENCY_REASONS[reason] } };
}
