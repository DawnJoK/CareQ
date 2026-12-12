// Reference ranges (adult, illustrative - not clinical advice) used to flag out-of-range values.
export const RANGES = {
  'HbA1c':             { min: 4.0,  max: 5.6,  unit: '%' },
  'Fasting Glucose':   { min: 70,   max: 99,   unit: 'mg/dL' },
  'Total Cholesterol': { min: 0,    max: 200,  unit: 'mg/dL' },
  'LDL':               { min: 0,    max: 100,  unit: 'mg/dL' },
  'Hemoglobin':        { min: 12.0, max: 17.5, unit: 'g/dL' },
  'Creatinine':        { min: 0.6,  max: 1.3,  unit: 'mg/dL' },
  'TSH':               { min: 0.4,  max: 4.0,  unit: 'mIU/L' },
};

export function flagValue(name, value) {
  const r = RANGES[name];
  if (!r) return { status: 'unknown', range: null };
  const status = value < r.min ? 'low' : value > r.max ? 'high' : 'normal';
  return { status, range: `${r.min}-${r.max} ${r.unit}`, unit: r.unit };
}

/** Plain-language summary for elderly patients (the brief's "plain-language lab report summaries"). */
export function plainSummary(values) {
  const bad = values.filter((v) => v.status === 'low' || v.status === 'high');
  if (!bad.length) return 'Good news: all of your results are inside the normal range.';
  const parts = bad.map((v) => `${v.name} is ${v.status === 'high' ? 'higher' : 'lower'} than normal (${v.value} ${v.unit}, normal ${v.range})`);
  return `${parts.join('; ')}. Please show this report to your doctor - you may want to book a follow-up.`;
}
