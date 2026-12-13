// End-to-end auth/RBAC smoke test against a running BFF (real stack or the in-memory stand-in).
//   node tools/smoke/auth-smoke.mjs            (default http://localhost:4000)
//   BASE=http://host:4000 node tools/smoke/auth-smoke.mjs
// Uses the fictional demo accounts from services/common/src/demo-accounts.js. Prints PASS/FAIL only, never secrets.
import { DEMO_PATIENTS, DEMO_STAFF } from '../../services/common/src/demo-accounts.js';
import { signToken } from '../../services/common/src/auth.js';

const BASE = process.env.BASE || 'http://localhost:4000';
const WAIT = Number(process.env.SMOKE_WAIT_MS || 1500); // how long to wait for a pushed event (CDC is slower than the stand-in)
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` ${extra}`}`); if (!ok) failed++; };

async function gql(query, variables = {}, token) {
  const r = await fetch(`${BASE}/graphql`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  return r.json();
}
const code = (res) => res.errors?.[0]?.extensions?.code;
const login = async (type, id, secret) => gql('mutation($t:String!,$i:String!,$s:String!){login(type:$t,id:$i,secret:$s){token user{id role name}}}', { t: type, i: id, s: secret });

const pat = DEMO_PATIENTS[0];
const other = DEMO_PATIENTS[1];
const doc = DEMO_STAFF.find((s) => s.role === 'doctor');
const nurse = DEMO_STAFF.find((s) => s.role === 'nurse');

// --- authentication ---
check('no token -> UNAUTHENTICATED', code(await gql('{ doctors { id } }')) === 'UNAUTHENTICATED');
check('garbage token -> UNAUTHENTICATED', code(await gql('{ doctors { id } }', {}, 'abc.def.ghi')) === 'UNAUTHENTICATED');
check('patient with wrong PIN is rejected', !(await login('patient', pat.cardNumber, '000000')).data);
check('unknown card number is rejected the same way', (await login('patient', 'CQ-9999', '000000')).errors?.[0]?.message === (await login('patient', pat.cardNumber, '111111')).errors?.[0]?.message);
const p = (await login('patient', pat.cardNumber, pat.pin)).data?.login;
check('patient logs in with card number + PIN', p?.user.role === 'patient');
const d = (await login('staff', doc.code, doc.password)).data?.login;
check('doctor logs in with staff ID + password', d?.user.role === 'doctor');
const n = (await login('staff', nurse.code, nurse.password)).data?.login;
check('nurse logs in', n?.user.role === 'nurse');
check('patient card number is not accepted as a staff login', !(await login('staff', pat.cardNumber, pat.pin)).data);

// --- patient isolation ---
const own = await gql('query($p:Int!){ prescriptions(patientId:$p){ medicine } vitals(patientId:$p){ id } }', { p: pat.id }, p?.token);
check('patient reads own prescriptions + vitals', !own.errors && own.data.prescriptions.length > 0);
check("patient cannot read another patient's prescriptions", code(await gql('query($p:Int!){ prescriptions(patientId:$p){ medicine } }', { p: other.id }, p?.token)) === 'FORBIDDEN');
check("patient cannot read another patient's labs", code(await gql('query($p:Int!){ labReports(patientId:$p){ id } }', { p: other.id }, p?.token)) === 'FORBIDDEN');
check('patient cannot search patients', code(await gql('{ searchPatients(q:"a"){ id } }', {}, p?.token)) === 'FORBIDDEN');
check('patient cannot call next patient', code(await gql('mutation{ advanceQueue(doctorId:1){ number } }', {}, p?.token)) === 'FORBIDDEN');
check('patient cannot write prescriptions', code(await gql('mutation($p:Int!){ addPrescription(patientId:$p,input:{medicine:"X",dosage:"1",pills:5,morning:true,afternoon:false,night:false,withFood:true}) }', { p: pat.id }, p?.token)) === 'FORBIDDEN');
check('patient cannot upload lab results', code(await gql('mutation($p:Int!){ uploadLabReport(patientId:$p,testName:"t",values:[{name:"HbA1c",value:5}]){ id } }', { p: pat.id }, p?.token)) === 'FORBIDDEN');
const q = await gql('{ queue(doctorId:1){ waiting{ patientName patientId } } }', {}, p?.token);
check("other patients' surnames are masked in the queue", q.data?.queue.waiting.filter((w) => w.patientId !== pat.id).every((w) => /^\S+( \S\.)?$/.test(w.patientName)));

// --- clinician permissions ---
check('doctor searches patients', (await gql('{ searchPatients(q:""){ id cardNumber } }', {}, d?.token)).data?.searchPatients.length > 0);
check('nurse records vitals', (await gql('mutation($p:Int!){ recordVitals(patientId:$p,input:{pulse:72,bpSystolic:120,bpDiastolic:80}) }', { p: pat.id }, n?.token)).data?.recordVitals === true);
check('vitals out of range are rejected', code(await gql('mutation($p:Int!){ recordVitals(patientId:$p,input:{pulse:900}) }', { p: pat.id }, n?.token)) === 'BAD_REQUEST');
check('nurse cannot write visit notes', code(await gql('mutation($p:Int!){ addVisitNote(patientId:$p,note:"hello there") }', { p: pat.id }, n?.token)) === 'FORBIDDEN');
check('doctor writes a visit note', (await gql('mutation($p:Int!){ addVisitNote(patientId:$p,note:"Smoke test note") }', { p: pat.id }, d?.token)).data?.addVisitNote === true);
check('doctor adds a prescription', (await gql('mutation($p:Int!){ addPrescription(patientId:$p,input:{medicine:"Smoke Med 5mg",dosage:"1 tablet",pills:30,morning:true,afternoon:false,night:false,withFood:true}) }', { p: pat.id }, d?.token)).data?.addPrescription === true);
check('nurse cannot add a prescription', code(await gql('mutation($p:Int!){ addPrescription(patientId:$p,input:{medicine:"Nope",dosage:"1",pills:5,morning:true,afternoon:false,night:false,withFood:true}) }', { p: pat.id }, n?.token)) === 'FORBIDDEN');
check('nurse uploads a lab result', (await gql('mutation($p:Int!){ uploadLabReport(patientId:$p,testName:"Smoke panel",values:[{name:"Hemoglobin",value:13}]){ id } }', { p: pat.id }, n?.token)).data?.uploadLabReport?.id !== undefined);

// --- queue ownership: a clinician acts only on their own queue / assigned doctors ---
const rao = (await login('staff', 'dr.rao', DEMO_STAFF.find((x) => x.code === 'dr.rao').password)).data?.login;
const devNurse = (await login('staff', 'nurse.dev', DEMO_STAFF.find((x) => x.code === 'nurse.dev').password)).data?.login;
check("a doctor cannot call another doctor's next patient", code(await gql('mutation{ advanceQueue(doctorId:2){ number } }', {}, rao?.token)) === 'FORBIDDEN');
check('an unassigned nurse cannot call the next patient', code(await gql('mutation{ advanceQueue(doctorId:1){ number } }', {}, devNurse?.token)) === 'FORBIDDEN');
check("a doctor cannot add a walk-in to another doctor's queue", code(await gql('mutation($p:Int){ takeToken(doctorId:2,patientId:$p){ number } }', { p: pat.id }, rao?.token)) === 'FORBIDDEN');
check('doctors do not register walk-ins, even on their own queue', code(await gql('mutation($p:Int){ takeToken(doctorId:1,patientId:$p){ number } }', { p: pat.id }, rao?.token)) === 'FORBIDDEN');
check('staff cannot book into an unassigned doctor\'s diary', code(await gql('mutation($p:Int,$s:String!){ bookAppointment(patientId:$p,doctorId:2,slotStart:$s){ id } }', { p: pat.id, s: new Date(Date.now() + 864e5).toISOString() }, rao?.token)) === 'FORBIDDEN');
const waiting1 = (await gql('{ queue(doctorId:1){ waiting{ tokenId } } }', {}, rao?.token)).data?.queue.waiting[0];
check('an unassigned nurse cannot mark a no-show', code(await gql('mutation($t:Int!){ markNoShow(tokenId:$t) }', { t: waiting1?.tokenId }, devNurse?.token)) === 'FORBIDDEN');

// --- transparency ---
const log = await gql('query($p:Int!){ accessLog(patientId:$p){ actor role action } }', { p: pat.id }, p?.token);
check('patient can see who accessed their record', Array.isArray(log.data?.accessLog) && log.data.accessLog.length > 0);
check('nurse cannot read the access log', code(await gql('query($p:Int!){ accessLog(patientId:$p){ actor } }', { p: pat.id }, n?.token)) === 'FORBIDDEN');

// --- doctor availability (rounds / meals / emergencies) ---
const joy = n;                                                    // nurse assigned to doctors 1 and 2
const dev = (await login('staff', DEMO_STAFF.find((x) => x.code === 'nurse.dev').code, DEMO_STAFF.find((x) => x.code === 'nurse.dev').password)).data?.login; // assigned to doctor 3 only
const drRao = (await login('staff', DEMO_STAFF.find((x) => x.code === 'dr.rao').code, DEMO_STAFF.find((x) => x.code === 'dr.rao').password)).data?.login;
const Q1 = '{ queue(doctorId:1){ availability{ state current{ id reason setBy } } waiting{ etaMinutes patientId } } }';
const SET = 'mutation($d:Int!,$r:String!,$m:Int!){ setAvailability(doctorId:$d,reason:$r,minutes:$m){ id reason setBy setByRole endsAt } }';
const pat3 = DEMO_PATIENTS[2];
const p3 = (await login('patient', pat3.cardNumber, pat3.pin)).data?.login;

const before = await gql(Q1, {}, p3?.token);
const etaBefore = before.data?.queue.waiting.find((w) => w.patientId === pat3.id)?.etaMinutes;
check('doctor starts out available', before.data?.queue.availability.state === 'available');

// a patient is told, live, over the push channel (identity comes from their token)
const events = [];
const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws');
await new Promise((resolve) => { ws.onopen = () => { ws.send(JSON.stringify({ type: 'sub', token: p3?.token, doctorIds: [1] })); resolve(); }; });
ws.onmessage = (e) => events.push(JSON.parse(e.data));

check('patient cannot mark a doctor away', code(await gql(SET, { d: 1, r: 'rounds', m: 30 }, p?.token)) === 'FORBIDDEN');
check('nurse NOT assigned to the doctor cannot change availability', code(await gql(SET, { d: 1, r: 'rounds', m: 30 }, dev?.token)) === 'FORBIDDEN');
const drNair = (await login('staff', 'dr.nair', DEMO_STAFF.find((x) => x.code === 'dr.nair').password)).data?.login;
check("a doctor cannot change another doctor's availability", code(await gql(SET, { d: 1, r: 'rounds', m: 30 }, drNair?.token)) === 'FORBIDDEN');
check('invalid reason is rejected', code(await gql(SET, { d: 1, r: 'nap', m: 30 }, joy?.token)) === 'BAD_REQUEST');
check('invalid duration is rejected', code(await gql(SET, { d: 1, r: 'rounds', m: 0 }, joy?.token)) === 'BAD_REQUEST');

const blk = await gql(SET, { d: 1, r: 'rounds', m: 30 }, joy?.token);
check('assigned nurse marks the doctor on rounds', blk.data?.setAvailability.reason === 'rounds' && blk.data.setAvailability.setByRole === 'nurse');
const blockId = blk.data?.setAvailability.id;
check('overlapping break is rejected', code(await gql(SET, { d: 1, r: 'meal', m: 15 }, joy?.token)) === 'BAD_REQUEST');

const during = await gql(Q1, {}, p3?.token);
const etaDuring = during.data?.queue.waiting.find((w) => w.patientId === pat3.id)?.etaMinutes;
check('patients see the doctor is away, who set it and why', during.data?.queue.availability.state === 'unavailable' && during.data.queue.availability.current.setBy === joy?.user.name);
check('wait estimate includes the time the doctor is away', etaDuring >= etaBefore + 28, `(before ${etaBefore}, during ${etaDuring})`);
check('cannot call the next patient while the doctor is away', code(await gql('mutation{ advanceQueue(doctorId:1){ number } }', {}, drRao?.token)) === 'BAD_REQUEST');
check('nurse not assigned cannot extend or end it', code(await gql('mutation($i:Int!){ endAvailability(id:$i) }', { i: blockId }, dev?.token)) === 'FORBIDDEN');
check('assigned nurse extends the break', (await gql('mutation($i:Int!){ extendAvailability(id:$i,addMinutes:15){ endsAt } }', { i: blockId }, joy?.token)).data?.extendAvailability?.endsAt !== undefined);

await new Promise((r) => setTimeout(r, WAIT));
const delay = events.find((e) => e.type === 'DOCTOR_DELAY');
check('waiting patient is notified with the reason', !!delay && delay.reason === 'rounds' && /on rounds/.test(delay.message));
check('notification names who updated it', !!delay && /updated by/i.test(delay.message));

check('the doctor can end the break early (Doctor is back)', (await gql('mutation($i:Int!){ endAvailability(id:$i) }', { i: blockId }, drRao?.token)).data?.endAvailability === true);
await new Promise((r) => setTimeout(r, WAIT));
check('patient is told the doctor is back', events.some((e) => e.type === 'DOCTOR_BACK'));
const after = await gql(Q1, {}, p3?.token);
check('doctor is available again and the wait goes back down', after.data?.queue.availability.state === 'available' && after.data.queue.waiting.find((w) => w.patientId === pat3.id)?.etaMinutes <= etaBefore + 1);

const later = await gql('mutation($d:Int!,$s:String){ setAvailability(doctorId:$d,reason:"meal",minutes:45,startsAt:$s){ id startsAt } }', { d: 2, s: new Date(Date.now() + 3 * 3600_000).toISOString() }, joy?.token);
check('a break can be scheduled for later and appears as upcoming', !!later.data?.setAvailability?.id);
check('cannot schedule more than 12 hours ahead', code(await gql('mutation($s:String){ setAvailability(doctorId:2,reason:"meal",minutes:30,startsAt:$s){ id } }', { s: new Date(Date.now() + 30 * 3600_000).toISOString() }, joy?.token)) === 'BAD_REQUEST');
ws.close();

// --- emergency booking ---
const open = async (token) => { const ev = []; const sock = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws'); await new Promise((r) => { sock.onopen = () => { sock.send(JSON.stringify({ type: 'sub', token, doctorIds: [1] })); r(); }; }); sock.onmessage = (e) => ev.push(JSON.parse(e.data)); return { ev, sock }; };
const staffWs = await open(joy?.token); const otherWs = await open(p3?.token); const ownerWs = await open(p?.token);
const TAKE = 'mutation($d:Int!,$e:String){ takeToken(doctorId:$d,emergencyReason:$e){ tokenId number emergencyReason triageStatus } }';
const QE = '{ queue(doctorId:1){ waiting{ tokenId patientId priority emergencyReason triageLevel triageStatus ahead } } }';

check('an unlisted emergency reason is rejected', code(await gql(TAKE, { d: 1, e: 'headache' }, p?.token)) === 'BAD_REQUEST');
const em = await gql(TAKE, { d: 1, e: 'chest_pain' }, p?.token);
check('patient books an emergency with a listed reason', em.data?.takeToken.emergencyReason === 'chest_pain' && em.data.takeToken.triageStatus === 'pending');
const emId = em.data?.takeToken.tokenId;
const mine = (await gql(QE, {}, p?.token)).data?.queue.waiting.find((w) => w.patientId === pat.id);
check('emergency patient goes to the front of the queue', mine?.ahead === 0 && mine.priority === true && mine.triageLevel === 1);
const seenByOther = (await gql(QE, {}, p3?.token)).data?.queue.waiting.find((w) => w.patientId === pat.id);
check("other patients see 'priority' but never the medical reason", seenByOther?.priority === true && seenByOther.emergencyReason === null && seenByOther.triageStatus === null);
const seenByNurse = (await gql(QE, {}, joy?.token)).data?.queue.waiting.find((w) => w.patientId === pat.id);
check('clinic staff see the reason and triage level', seenByNurse?.emergencyReason === 'chest_pain' && seenByNurse.triageLevel === 1);
await new Promise((r) => setTimeout(r, WAIT));
const alert = staffWs.ev.find((e) => e.type === 'EMERGENCY_ALERT');
const nair = (await login('staff', 'dr.nair', DEMO_STAFF.find((x) => x.code === 'dr.nair').password)).data?.login;
check("another doctor cannot see the emergency reason in that queue", (await gql(QE, {}, nair?.token)).data?.queue.waiting.every((w) => w.emergencyReason === null));
check('clinic staff get a live emergency alert', !!alert && alert.level === 1 && /Chest pain/.test(alert.message));
check('other patients never receive emergency alerts', !otherWs.ev.some((e) => e.type === 'EMERGENCY_ALERT') && !ownerWs.ev.some((e) => e.type === 'EMERGENCY_ALERT'));
check('the patient is told the request was sent (with the 108 reminder)', ownerWs.ev.some((e) => e.type === 'EMERGENCY_REGISTERED' && /108/.test(e.message)));
check('a patient cannot review emergency requests', code(await gql('mutation($t:Int!){ reviewEmergency(tokenId:$t,confirm:false) }', { t: emId }, p?.token)) === 'FORBIDDEN');
check('staff downgrade a non-emergency to the regular queue', (await gql('mutation($t:Int!){ reviewEmergency(tokenId:$t,confirm:false) }', { t: emId }, joy?.token)).data?.reviewEmergency === true);
await new Promise((r) => setTimeout(r, WAIT));
const afterTriage = (await gql(QE, {}, p?.token)).data?.queue.waiting.find((w) => w.patientId === pat.id);
check('downgraded patient loses priority and the status is shown', afterTriage?.priority === false && afterTriage.triageStatus === 'downgraded' && afterTriage.ahead >= 1);
check('the patient is told about the decision', ownerWs.ev.some((e) => e.type === 'TRIAGE_UPDATE' && e.status === 'downgraded'));
check('second emergency of the day is allowed', (await gql(TAKE, { d: 2, e: 'injury' }, p?.token)).data?.takeToken.emergencyReason === 'injury');
check('third emergency of the day is refused (abuse guard)', code(await gql(TAKE, { d: 3, e: 'bleeding' }, p?.token)) === 'TOO_MANY_ATTEMPTS');
[staffWs, otherWs, ownerWs].forEach((x) => x.sock.close());

// --- patient registration (front desk) ---
const REG = 'mutation($n:String!,$a:Int!,$ph:String){registerPatient(name:$n,age:$a,phone:$ph){pin patient{id cardNumber}}}';
const phone = `+91-9${String(Date.now()).slice(-9)}`;
check('doctor cannot register a patient', code(await gql(REG, { n: 'Meena Pillai', a: 29 }, d?.token)) === 'FORBIDDEN');
check('patient cannot register a patient', code(await gql(REG, { n: 'Meena Pillai', a: 29 }, p?.token)) === 'FORBIDDEN');
check('registration with an impossible age is rejected', code(await gql(REG, { n: 'Meena Pillai', a: 500 }, n?.token)) === 'BAD_REQUEST');
const reg = (await gql(REG, { n: 'Meena Pillai', a: 29, ph: phone }, n?.token)).data?.registerPatient;
check('nurse registers a new patient and gets a card number and 6-digit PIN', /^CQ-\d{4,}$/.test(reg?.patient.cardNumber ?? '') && /^\d{6}$/.test(reg?.pin ?? ''));
check('the new patient can sign in with that card and PIN', (await login('patient', reg?.patient.cardNumber ?? '-', reg?.pin ?? '-')).data?.login.user.role === 'patient');
check('registering the same patient twice is refused', /already registered/.test((await gql(REG, { n: 'meena pillai', a: 29, ph: phone }, n?.token)).errors?.[0]?.message ?? ''));

// --- a sign-in that has no patient behind it must not be able to break a queue ---
const ghost = signToken({ sub: 999999, role: 'patient', name: 'Nobody' }, { expiresInSec: 60 });
check('a session with no patient record cannot book', code(await gql('mutation{takeToken(doctorId:1){number}}', {}, ghost)) === 'UNAUTHENTICATED');
check('the queue still loads afterwards', !(await gql('{queue(doctorId:1){waiting{patientName}}}', {}, n?.token)).errors);

// --- forgotten PIN ---
const RESET = 'mutation($p:Int!){resetPatientPin(patientId:$p){pin patient{cardNumber}}}';
const card = reg?.patient.cardNumber ?? '-';
check('doctor cannot reset a PIN', code(await gql(RESET, { p: reg?.patient.id }, d?.token)) === 'FORBIDDEN');
check('patient cannot reset a PIN', code(await gql(RESET, { p: pat.id }, p?.token)) === 'FORBIDDEN');
for (let i = 0; i < 5; i++) await login('patient', card, 'wrong-pin');
check('a patient who forgot the PIN gets locked out', code(await login('patient', card, reg?.pin ?? '-')) === 'TOO_MANY_ATTEMPTS');
const fresh = (await gql(RESET, { p: reg?.patient.id }, n?.token)).data?.resetPatientPin;
check('nurse issues a new PIN', /^\d{6}$/.test(fresh?.pin ?? ''));
check('the new PIN works and the lockout is lifted', (await login('patient', card, fresh?.pin ?? '-')).data?.login.user.role === 'patient');
check('the old PIN no longer works', fresh?.pin === reg?.pin || !(await login('patient', card, reg?.pin ?? '-')).data);

// --- lockout (last: it locks the target account) ---
const victim = DEMO_PATIENTS[4];
for (let i = 0; i < 5; i++) await login('patient', victim.cardNumber, '000000');
const locked = await login('patient', victim.cardNumber, victim.pin);
check('account locks after 5 failed attempts (even with the right PIN)', code(locked) === 'TOO_MANY_ATTEMPTS');

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll auth checks passed');
process.exit(failed ? 1 : 0);
