// Health records. Two entry points from one package:
//   PatientRecord       - a patient's own vitals, visit summaries and "who viewed my record" (read-only)
//   ClinicianPatients   - doctors/nurses search patients and update their chart (role limits enforced by the backend)
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { gql, useAsync, useSession, haptic, colors, fmtDate } from '@careq/mfe-sdk';
import { Btn, Card, T, Badge, Avatar, Page, Cols, Stat, StatRow, SectionTitle, EmptyState, Field, Chip } from '@careq/mfe-sdk/src/ui.js';

export const manifest = { id: 'records', title: 'Records', icon: 'document-text' };

const AT = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };
const bp = (v) => (v.bpSystolic ? `${v.bpSystolic}/${v.bpDiastolic}` : '—');
const bpHigh = (v) => v && (v.bpSystolic >= 140 || v.bpDiastolic >= 90);
const ACTIONS = {
  VIEW_PROFILE: 'viewed your profile', VIEW_PRESCRIPTIONS: 'viewed your prescriptions', VIEW_LABS: 'viewed your lab reports', VIEW_VITALS: 'viewed your vitals',
  VIEW_NOTES: 'viewed your visit notes', VIEW_APPOINTMENTS: 'viewed your appointments', RECORD_VITALS: 'recorded your vitals', ADD_VISIT_NOTE: 'added a visit note',
  ADD_PRESCRIPTION: 'added a prescription', UPLOAD_LAB: 'uploaded a lab result', REGISTER_WALKIN: 'registered you at the desk', REGISTER_PATIENT: 'created your patient record', RESET_PIN: 'reset your card PIN', BOOK_APPOINTMENT: 'booked an appointment',
};

// ---------- shared blocks ----------
function Section({ title, action, children }) {
  return (
    <View style={{ marginBottom: 8 }}>
      <SectionTitle right={action}>{title}</SectionTitle>
      {children}
    </View>
  );
}

function VitalsView({ vitals }) {
  const { lang } = useSession();
  const last = vitals[0];
  if (!last) return <Card><EmptyState icon="pulse-outline" text="No vitals recorded yet." /></Card>;
  return (
    <>
      <StatRow>
        <Stat label="Blood pressure" value={bp(last)} hint={bpHigh(last) ? 'Above target' : 'mmHg'} icon="heart" tone={bpHigh(last) ? 'warn' : 'ok'} />
        <Stat label="Pulse" value={last.pulse ?? '—'} hint="beats / min" icon="pulse" />
        <Stat label="SpO₂" value={last.spo2 ? `${last.spo2}%` : '—'} hint="oxygen saturation" icon="water" />
        <Stat label="Weight" value={last.weightKg ? `${last.weightKg} kg` : '—'} hint={last.tempC ? `Temp ${last.tempC}°C` : ' '} icon="fitness" />
      </StatRow>
      <Card flush>
        {vitals.slice(0, 8).map((v, i) => (
          <View key={v.id} style={{ flexDirection: 'row', alignItems: 'center', padding: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>{fmtDate(v.recordedAt, lang, AT)}</T>
              <T k="small" color={colors.muted}>by {v.recordedBy}</T>
            </View>
            <T style={{ marginRight: 12 }}>BP {bp(v)}</T>
            <T color={colors.muted}>♥ {v.pulse ?? '—'}</T>
          </View>
        ))}
      </Card>
    </>
  );
}

function NotesView({ notes }) {
  const { lang } = useSession();
  if (!notes.length) return <Card><EmptyState icon="document-outline" text="No visit notes yet." /></Card>;
  return notes.map((n) => (
    <Card key={n.id}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T style={{ fontWeight: '700' }}>{n.author}</T><T k="small" color={colors.muted}>{fmtDate(n.createdAt, lang)}</T></View>
      <T style={{ marginTop: 6 }}>{n.note}</T>
    </Card>
  ));
}

// ---------- patient: own record ----------
export function PatientRecord() {
  const { patientId, lang } = useSession();
  const d = useAsync(() => gql('query($p:Int!){ vitals(patientId:$p){id recordedAt recordedBy bpSystolic bpDiastolic pulse spo2 tempC weightKg} visitNotes(patientId:$p){id createdAt author note} accessLog(patientId:$p){at actor role action} }', { p: patientId }), [patientId], 'record');
  const data = d.data;
  return (
    <Page title="My record" subtitle="Vitals, visit summaries and who viewed your record" loading={d.loading && !d.data}>
      <Section title="Vitals"><VitalsView vitals={data?.vitals ?? []} /></Section>
      <Cols ratio={[1, 1]}>
        <Section title="Visit summaries"><NotesView notes={data?.visitNotes ?? []} /></Section>
        <Section title="Who viewed my record" action={<Badge tone="info" icon="shield-checkmark" label="Private" />}>
          <Card flush>
            {!(data?.accessLog ?? []).length && <EmptyState icon="eye-off-outline" text="No clinician access recorded." />}
            {(data?.accessLog ?? []).map((a, i) => (
              <View key={`${a.at}-${i}`} style={{ padding: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                <T><T style={{ fontWeight: '700' }}>{a.actor}</T> {ACTIONS[a.action] ?? a.action.toLowerCase().replace(/_/g, ' ')}</T>
                <T k="small" color={colors.muted}>{a.role} · {fmtDate(a.at, lang, AT)}</T>
              </View>
            ))}
          </Card>
        </Section>
      </Cols>
    </Page>
  );
}

// ---------- clinician: patient search + chart ----------
export function ClinicianPatients() {
  const { user } = useSession();
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState(null); // { patient, pin } - shown once, never cached
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const h = setTimeout(() => gql('query($q:String){searchPatients(q:$q){id name cardNumber age}}', { q }).then((r) => setResults(r.searchPatients)).catch(() => setResults([])), 200);
    return () => clearTimeout(h);
  }, [q, created]);

  return (
    <Page title="Patients" subtitle="Search and update patient charts">
      <Cols ratio={[1, 2.4]}>
        <View>
          {user.role === 'nurse' && !adding && !created && <Btn icon="person-add" title="Register new patient" onPress={() => setAdding(true)} style={{ marginBottom: 14 }} />}
          {adding && <RegisterForm onCancel={() => setAdding(false)} onDone={(r) => { setAdding(false); setCreated(r); setSelected(r.patient); setQ(''); }} />}
          {!!created && <NewCard created={created} onClose={() => setCreated(null)} />}
          <Card>
            <Field label="Find a patient" icon="search" value={q} onChangeText={setQ} placeholder="Name or card number" style={{ marginBottom: 6 }} />
            {results.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', padding: 8, marginTop: 4, borderRadius: 10, backgroundColor: selected?.id === p.id ? colors.soft : 'transparent' }}>
                <Avatar name={p.name} dim={34} tone={selected?.id === p.id ? colors.primary : '#C2A0B1'} />
                <View style={{ flex: 1, marginLeft: 10 }}><T style={{ fontWeight: '600' }}>{p.name}</T><T k="small" color={colors.muted}>{p.cardNumber} · age {p.age}</T></View>
                <Btn compact kind={selected?.id === p.id ? 'secondary' : 'ghost'} title={selected?.id === p.id ? 'Open' : 'Open chart'} onPress={() => { haptic(); setSelected(p); }} />
              </View>
            ))}
            {!results.length && <T k="small" color={colors.muted}>No matching patients.</T>}
          </Card>
        </View>
        <View>{selected ? <Chart key={selected.id} patient={selected} /> : <Card><EmptyState icon="folder-open-outline" text="Select a patient to open their chart. Opening a chart is recorded in the audit log." /></Card>}</View>
      </Cols>
    </Page>
  );
}

function Chart({ patient }) {
  const { user, lang } = useSession();
  const isDoctor = user.role === 'doctor';
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null); // which add-form is showing
  const c = useAsync(() => gql(`query($p:Int!){
    vitals(patientId:$p){id recordedAt recordedBy bpSystolic bpDiastolic pulse spo2 tempC weightKg}
    visitNotes(patientId:$p){id createdAt author note}
    prescriptions(patientId:$p){id medicine dosage morning afternoon night withFood pillsRemaining daysLeft refillAlert doctorName}
    labReports(patientId:$p){id testName summary hasAlerts createdAt values{name value unit status range}}
  }`, { p: patient.id }), [patient.id]);
  const d = c.data;
  const done = (m) => { setMsg(m); setOpen(null); c.reload(); };
  const toggle = (k) => setOpen((o) => (o === k ? null : k));

  return (
    <View>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar name={patient.name} dim={48} />
          <View style={{ flex: 1, marginLeft: 12 }}><T k="h">{patient.name}</T><T k="small" color={colors.muted}>{patient.cardNumber} · age {patient.age}</T></View>
          <Badge tone={isDoctor ? 'info' : 'neutral'} label={isDoctor ? 'Doctor access' : 'Nurse access'} icon="shield-checkmark" />
        </View>
      </Card>
      {!!msg && <Card tone="ok"><T color={colors.ok}>{msg}</T></Card>}
      {user.role === 'nurse' && <PinReset patient={patient} />}

      <Section title="Vitals" action={<Btn compact kind="secondary" icon="add" title="Record vitals" onPress={() => toggle('vitals')} />}>
        {open === 'vitals' && <VitalsForm patientId={patient.id} onDone={done} />}
        <VitalsView vitals={d?.vitals ?? []} />
      </Section>

      <Section title="Visit notes" action={isDoctor ? <Btn compact kind="secondary" icon="add" title="Add note" onPress={() => toggle('note')} /> : <Badge tone="neutral" label="Doctors only" />}>
        {open === 'note' && <NoteForm patientId={patient.id} onDone={done} />}
        <NotesView notes={d?.visitNotes ?? []} />
      </Section>

      <Section title="Prescriptions" action={isDoctor ? <Btn compact kind="secondary" icon="add" title="Prescribe" onPress={() => toggle('rx')} /> : <Badge tone="neutral" label="Doctors only" />}>
        {open === 'rx' && <RxForm patientId={patient.id} onDone={done} />}
        {!(d?.prescriptions ?? []).length && <Card><EmptyState icon="medkit-outline" text="No prescriptions." /></Card>}
        {(d?.prescriptions ?? []).map((p) => (
          <Card key={p.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T k="h">{p.medicine}</T>
                <T k="small" color={colors.muted}>{p.dosage} · {[p.morning && 'morning', p.afternoon && 'afternoon', p.night && 'night'].filter(Boolean).join(', ')} · {p.withFood ? 'after food' : 'empty stomach'}</T>
              </View>
              <Badge tone={p.refillAlert ? 'bad' : 'neutral'} label={`${p.pillsRemaining} left`} icon={p.refillAlert ? 'alert-circle' : undefined} />
            </View>
          </Card>
        ))}
      </Section>

      <Section title="Lab reports" action={<Btn compact kind="secondary" icon="add" title="Enter result" onPress={() => toggle('lab')} />}>
        {open === 'lab' && <LabForm patientId={patient.id} onDone={done} />}
        {!(d?.labReports ?? []).length && <Card><EmptyState icon="flask-outline" text="No lab reports." /></Card>}
        {(d?.labReports ?? []).map((r) => (
          <Card key={r.id} tone={r.hasAlerts ? 'warn' : undefined}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View><T k="h">{r.testName}</T><T k="small" color={colors.muted}>{fmtDate(r.createdAt, lang)}</T></View>
              <Badge tone={r.hasAlerts ? 'warn' : 'ok'} label={r.hasAlerts ? 'Out of range' : 'Normal'} />
            </View>
            {r.values.map((v) => (
              <View key={v.name} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 }}>
                <T k="small">{v.name}</T>
                <T k="small" color={v.status === 'normal' ? colors.ink : colors.bad} style={{ fontWeight: '700' }}>{v.value} {v.unit} ({v.status})</T>
              </View>
            ))}
          </Card>
        ))}
      </Section>
    </View>
  );
}

// ---------- forms ----------
const num = (s) => (String(s).trim() === '' ? undefined : Number(s));

function RegisterForm({ onDone, onCancel }) {
  const [f, setF] = useState({ name: '', age: '', phone: '' });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const age = num(f.age);
    if (!f.name.trim()) { setError('Enter the full name (letters only, 2 to 80 characters)'); return; }
    if (!Number.isInteger(age)) { setError('Age must be a whole number from 0 to 120'); return; }
    setBusy(true); setError('');
    try {
      const r = await gql('mutation($n:String!,$a:Int!,$ph:String){registerPatient(name:$n,age:$a,phone:$ph){pin patient{id name cardNumber age}}}', { n: f.name, a: age, ph: f.phone });
      haptic('success'); onDone(r.registerPatient);
    } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <FormShell title="Register new patient" error={error} busy={busy} onSubmit={submit} submitLabel="Create patient card">
      <Field label="Full name" value={f.name} onChangeText={set('name')} autoCapitalize="words" maxLength={80} />
      <Field label="Age" value={f.age} onChangeText={set('age')} keyboardType="number-pad" maxLength={3} />
      <Field label="Phone (optional)" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={20} />
      <Btn compact kind="ghost" title="Cancel" onPress={onCancel} />
    </FormShell>
  );
}

/** Forgotten PIN: confirm identity, then issue a new one. The old PIN stops working at once. */
function PinReset({ patient }) {
  const [step, setStep] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const reset = async () => {
    setStep('busy'); setError('');
    try {
      const r = await gql('mutation($p:Int!){resetPatientPin(patientId:$p){pin patient{id name cardNumber age}}}', { p: patient.id });
      haptic('success'); setResult(r.resetPatientPin);
    } catch (e) { setError(e.message); }
    setStep('idle');
  };
  if (result) return <NewCard title="New PIN issued" created={result} onClose={() => setResult(null)} />;
  if (step === 'idle') {
    return (
      <View style={{ marginBottom: 14, alignItems: 'flex-start' }}>
        <Btn compact kind="ghost" icon="key" title="Forgot PIN? Reset it" onPress={() => setStep('confirm')} />
        {!!error && <T color={colors.bad}>{error}</T>}
      </View>
    );
  }
  return (
    <Card tone="warn">
      <T k="h">Check who is asking first</T>
      <T style={{ marginTop: 6 }}>Ask for the patient card and a photo ID. The old PIN stops working as soon as you reset it.</T>
      <Btn icon="key" title="I have checked. Reset PIN" onPress={reset} disabled={step === 'busy'} />
      <Btn compact kind="ghost" title="Cancel" onPress={() => setStep('idle')} style={{ marginTop: 10 }} />
    </Card>
  );
}

function NewCard({ created, onClose, title = 'Patient registered' }) {
  return (
    <Card tone="ok">
      <T k="h" style={{ marginBottom: 8 }}>{title}</T>
      <T style={{ fontWeight: '600' }}>{created.patient.name}</T>
      <T k="label" color={colors.muted} style={{ marginTop: 10 }}>Card number</T>
      <T k="h">{created.patient.cardNumber}</T>
      <T k="label" color={colors.muted} style={{ marginTop: 10 }}>Card PIN</T>
      <T k="h">{created.pin}</T>
      <T k="small" style={{ marginVertical: 10 }}>Write these on the patient card now. The PIN is not shown again.</T>
      <Btn compact icon="checkmark" title="Done" onPress={onClose} />
    </Card>
  );
}


function FormShell({ title, error, children, onSubmit, submitLabel, busy }) {
  return (
    <Card tone="info">
      <T k="h" style={{ marginBottom: 10 }}>{title}</T>
      {children}
      {!!error && <T color={colors.bad} style={{ marginTop: 4 }}>{error}</T>}
      <Btn icon="save" title={busy ? 'Saving…' : submitLabel} onPress={onSubmit} disabled={busy} />
    </Card>
  );
}

function useSubmit(fn, onDone, okMsg) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError('');
    try { await fn(); haptic('success'); onDone(okMsg); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return { error, busy, submit };
}

function VitalsForm({ patientId, onDone }) {
  const [f, setF] = useState({ bpSystolic: '', bpDiastolic: '', pulse: '', spo2: '', tempC: '', weightKg: '' });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const { error, busy, submit } = useSubmit(
    () => gql('mutation($p:Int!,$i:VitalInput!){recordVitals(patientId:$p,input:$i)}', { p: patientId, i: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, num(v)]).filter(([, v]) => v !== undefined)) }),
    onDone, 'Vitals recorded.');
  return (
    <FormShell title="Record vitals" error={error} busy={busy} onSubmit={submit} submitLabel="Save vitals">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {[['bpSystolic', 'Systolic (mmHg)'], ['bpDiastolic', 'Diastolic (mmHg)'], ['pulse', 'Pulse (bpm)'], ['spo2', 'SpO₂ (%)'], ['tempC', 'Temp (°C)'], ['weightKg', 'Weight (kg)']].map(([k, label]) => (
          <View key={k} style={{ flexBasis: 150, flexGrow: 1 }}><Field label={label} value={f[k]} onChangeText={set(k)} keyboardType="decimal-pad" style={{ marginBottom: 0 }} /></View>
        ))}
      </View>
    </FormShell>
  );
}

function NoteForm({ patientId, onDone }) {
  const [note, setNote] = useState('');
  const { error, busy, submit } = useSubmit(() => gql('mutation($p:Int!,$n:String!){addVisitNote(patientId:$p,note:$n)}', { p: patientId, n: note }), onDone, 'Visit note saved.');
  return (
    <FormShell title="Add visit note" error={error} busy={busy} onSubmit={submit} submitLabel="Save note">
      <Field label="Note (visible to the patient)" value={note} onChangeText={setNote} multiline autoCapitalize="sentences" placeholder="Findings, plan, follow-up…" maxLength={2000} />
    </FormShell>
  );
}

function RxForm({ patientId, onDone }) {
  const [f, setF] = useState({ medicine: '', dosage: '1 tablet', pills: '30', morning: true, afternoon: false, night: false, withFood: true });
  const { error, busy, submit } = useSubmit(
    () => gql('mutation($p:Int!,$i:PrescriptionInput!){addPrescription(patientId:$p,input:$i)}', { p: patientId, i: { ...f, pills: Number(f.pills) } }),
    onDone, 'Prescription added.');
  return (
    <FormShell title="New prescription" error={error} busy={busy} onSubmit={submit} submitLabel="Add prescription">
      <Field label="Medicine" value={f.medicine} onChangeText={(v) => setF({ ...f, medicine: v })} placeholder="e.g. Metformin 500mg" autoCapitalize="words" />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Field label="Dosage" value={f.dosage} onChangeText={(v) => setF({ ...f, dosage: v })} /></View>
        <View style={{ flex: 1 }}><Field label="Pills supplied" value={f.pills} onChangeText={(v) => setF({ ...f, pills: v })} keyboardType="number-pad" /></View>
      </View>
      <T k="label" color={colors.muted} style={{ marginBottom: 8 }}>When to take</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {['morning', 'afternoon', 'night'].map((s) => <Chip key={s} label={s[0].toUpperCase() + s.slice(1)} active={f[s]} onPress={() => setF({ ...f, [s]: !f[s] })} />)}
        <Chip label={f.withFood ? 'After food' : 'Empty stomach'} active={f.withFood} onPress={() => setF({ ...f, withFood: !f.withFood })} />
      </View>
    </FormShell>
  );
}

const TEMPLATES = { 'Diabetes panel': ['HbA1c', 'Fasting Glucose'], 'Lipid panel': ['Total Cholesterol', 'LDL'], 'Blood & kidney': ['Hemoglobin', 'Creatinine', 'TSH'] };

function LabForm({ patientId, onDone }) {
  const [tpl, setTpl] = useState('Diabetes panel');
  const [vals, setVals] = useState({});
  const analytes = TEMPLATES[tpl];
  const { error, busy, submit } = useSubmit(async () => {
    const values = analytes.map((name) => ({ name, value: num(vals[name]) })).filter((v) => v.value !== undefined && !Number.isNaN(v.value));
    if (!values.length) throw new Error('Enter at least one result.');
    await gql('mutation($p:Int!,$t:String!,$v:[LabValueInput!]!){uploadLabReport(patientId:$p,testName:$t,values:$v){id}}', { p: patientId, t: tpl, v: values });
  }, (m) => onDone(`${m} The patient has been notified.`), 'Lab result saved.');
  return (
    <FormShell title="Enter lab result" error={error} busy={busy} onSubmit={submit} submitLabel="Save and notify patient">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Object.keys(TEMPLATES).map((k) => <Chip key={k} label={k} active={tpl === k} onPress={() => { setTpl(k); setVals({}); }} />)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {analytes.map((name) => (
          <View key={name} style={{ flexBasis: 160, flexGrow: 1 }}><Field label={name} value={vals[name] ?? ''} onChangeText={(v) => setVals({ ...vals, [name]: v })} keyboardType="decimal-pad" style={{ marginBottom: 0 }} /></View>
        ))}
      </View>
    </FormShell>
  );
}

export default PatientRecord;
