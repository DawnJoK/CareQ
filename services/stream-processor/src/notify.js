/** Turns queue state into patient-facing notifications (pure, unit-tested). */
export function queueNotification(entry, doctorName) {
  const { ahead } = entry;
  let kind = 'QUEUE_UPDATE';
  let message = `${ahead} patient${ahead === 1 ? '' : 's'} ahead of you for ${doctorName}. About ${entry.etaMinutes} min.`;
  if (ahead === 0) { kind = 'NEXT_IN_LINE'; message = `You are next for ${doctorName}. Please be at the door.`; }
  else if (ahead <= 3) { kind = 'NEAR_TURN'; message = `${ahead} patient${ahead === 1 ? '' : 's'} ahead of you for ${doctorName}. Time to head in (about ${entry.etaMinutes} min).`; }
  return { type: kind, patientId: entry.patientId, tokenId: entry.tokenId, number: entry.number, ahead, etaMinutes: entry.etaMinutes, doctorName, message };
}

export function labNotification(evt) {
  const flagged = evt.outOfRange?.length;
  return {
    type: 'REPORT_READY', patientId: evt.patientId, reportId: evt.reportId, testName: evt.testName, outOfRange: evt.outOfRange || [],
    message: flagged
      ? `Your ${evt.testName} report is ready. ${evt.outOfRange.join(', ')} outside normal range - please review with your doctor.`
      : `Your ${evt.testName} report is ready. All values are normal.`,
  };
}

const PHRASE = {
  rounds: 'on rounds', break: 'taking a short break', meal: 'on a meal break', emergency: 'attending an emergency',
  surgery: 'in surgery', meeting: 'in a meeting', other: 'briefly unavailable',
};
const fmt = (iso, tz) => new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: tz }).format(new Date(iso));

/**
 * Tells a waiting patient what changed about the doctor's availability and what it means for them.
 * kind: STARTED | CHANGED | SCHEDULED | ENDED.  block: { reason, startsAt, endsAt, setBy }
 */
export function availabilityNotification(kind, block, doctorName, entry, tz = 'Asia/Kolkata') {
  const reason = PHRASE[block.reason] ? block.reason : 'other';
  const base = {
    patientId: entry.patientId, tokenId: entry.tokenId, doctorName, reason, until: block.endsAt, from: block.startsAt,
    setBy: block.setBy, etaMinutes: entry.etaMinutes,
  };
  const by = block.setBy ? ` (updated by ${block.setBy})` : '';
  if (kind === 'ENDED') return { ...base, type: 'DOCTOR_BACK', message: `${doctorName} is back and consultations have resumed. Your wait is about ${entry.etaMinutes} min.` };
  if (kind === 'SCHEDULED') {
    return { ...base, type: 'DOCTOR_SCHEDULED', message: `${doctorName} will be ${PHRASE[reason]} from ${fmt(block.startsAt, tz)} to ${fmt(block.endsAt, tz)} today${by}. Patients seen after that time will wait a little longer.` };
  }
  return { ...base, type: 'DOCTOR_DELAY', message: `${doctorName} is ${PHRASE[reason]} until about ${fmt(block.endsAt, tz)}${by}. Your wait is now about ${entry.etaMinutes} min.` };
}

export const EMERGENCY_LABELS = {
  chest_pain: 'Chest pain or pressure', breathing: 'Severe difficulty breathing', stroke: 'Stroke signs',
  unconscious: 'Fainting, unconsciousness or seizure', bleeding: 'Heavy bleeding that will not stop', allergy: 'Severe allergic reaction',
  infant_fever: 'High fever in a baby under 3 months', injury: 'Serious injury or suspected fracture',
  pregnancy: 'Pregnancy emergency', diabetic: 'Very high or low blood sugar with confusion',
};

/** Goes to clinic staff only (never to patients): who, why, how urgent. */
export function emergencyAlert({ reason, level, number, tokenId, doctorId, doctorName, patientName }) {
  const label = EMERGENCY_LABELS[reason] ?? 'Emergency';
  return {
    type: 'EMERGENCY_ALERT', doctorId, tokenId, number, reason, level, doctorName, patientName,
    message: `${level === 1 ? 'IMMEDIATE' : 'URGENT'} emergency: ${label}. ${patientName}, token #${number} for ${doctorName}. Please review now.`,
  };
}

export const emergencyRegistered = (patientId, level) => ({
  type: 'EMERGENCY_REGISTERED', patientId,
  message: `Your emergency request was sent to the care team and you are ${level === 1 ? 'at the front of' : 'near the front of'} the queue. If you think your life is in danger, call 108 now.`,
});

export const triageUpdate = (patientId, status) => ({
  type: 'TRIAGE_UPDATE', patientId, status,
  message: status === 'confirmed'
    ? 'The care team confirmed your priority. Please stay close to the consultation room.'
    : 'The care team reviewed your request and placed you in the regular queue. If you feel worse, tell the front desk or call 108.',
});
