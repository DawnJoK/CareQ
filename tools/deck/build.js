// Builds docs/CareQ-Hackathon-Deck.pptx  (run: npm install && npm run build)
const pptxgen = require('pptxgenjs');
const path = require('path');
const fs = require('fs');
const SKILL = 'C:/Users/dawnj/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/local-agent-mode-sessions/skills-plugin/659b9870-86df-46bc-b3e8-dffb370aedf3/fc62a348-63fe-4227-b80e-4a86448dad3a/skills/pptx';
let applyTheme = null;
try { ({ applyTheme } = require(SKILL + '/scripts/apply_theme.js')); } catch { /* optional */ }

const NAVY = '3D1A2B', BLUE = 'C2256B', TEAL = 'A8458F', CORAL = 'E5533D', SOFT = 'FCE4EE', BG = 'FFF4F8', MUTED = '7A5A68', WHITE = 'FFFFFF', LINE = 'F3D9E4';
const THEME = { name: 'CareQ', headFontFace: 'Cambria', bodyFontFace: 'Calibri', colors: {
  dk1: NAVY, lt1: WHITE, dk2: BLUE, lt2: BG, accent1: BLUE, accent2: TEAL, accent3: CORAL, accent4: 'F2A900', accent5: '6C5CE7', accent6: MUTED, hlink: BLUE, folHlink: MUTED } };

const pres = new pptxgen();
pres.layout = 'LAYOUT_16x9';
pres.title = 'CareQ - Clinic Queue, Lab Report & Medicine Reminder App';
pres.author = 'CareQ';
pres.theme = { headFontFace: 'Cambria', bodyFontFace: 'Calibri' };
const S = pres.ShapeType;

pres.defineSlideMaster({
  title: 'CONTENT', background: { color: WHITE },
  objects: [{ placeholder: { options: { name: 'title', type: 'title', x: 0.5, y: 0.28, w: 7.6, h: 0.75, fontFace: 'Cambria', fontSize: 28, bold: true, color: NAVY, align: 'left', valign: 'middle', margin: 0 }, text: '' } }],
  slideNumber: { x: 9.1, y: 5.2, w: 0.5, h: 0.3, color: MUTED, fontSize: 10, align: 'right' },
});
pres.defineSlideMaster({
  title: 'DARK', background: { color: NAVY },
  objects: [{ placeholder: { options: { name: 'title', type: 'title', x: 0.7, y: 1.5, w: 8.6, h: 1.1, fontFace: 'Cambria', fontSize: 44, bold: true, color: WHITE, align: 'left', valign: 'middle', margin: 0 }, text: '' } }],
});

let n = 0;
function content(title, req, notes) {
  n++;
  const s = pres.addSlide({ masterName: 'CONTENT' });
  s.addText(title, { placeholder: 'title' });
  if (req) {
    s.addShape(S.roundRect, { x: 8.2, y: 0.45, w: 1.3, h: 0.38, fill: { color: SOFT }, line: { color: SOFT }, rectRadius: 0.1, objectName: 'Req tag' });
    s.addText(req, { x: 8.2, y: 0.45, w: 1.3, h: 0.38, align: 'center', valign: 'middle', fontSize: 12, bold: true, color: BLUE, margin: 0, isTextBox: true });
  }
  if (notes) s.addNotes(notes);
  return s;
}
const box = (s, x, y, w, h, text, o = {}) => {
  s.addShape(o.round === false ? S.rect : S.roundRect, { x, y, w, h, fill: { color: o.fill ?? SOFT }, line: { color: o.line ?? o.fill ?? SOFT, width: o.dashed ? 1.25 : 1, dashType: o.dashed ? 'dash' : 'solid' }, rectRadius: 0.08 });
  s.addText(text, { x, y, w, h, align: o.align ?? 'center', valign: 'middle', fontSize: o.size ?? 12, bold: o.bold ?? false, color: o.color ?? NAVY, margin: 4, isTextBox: true, fontFace: o.mono ? 'Courier New' : undefined });
};
const arrow = (s, x1, y1, x2, y2, color = MUTED) => {
  const o = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), line: { color, width: 1.5, endArrowType: 'triangle' } };
  if (x2 < x1) o.flipH = true; if (y2 < y1) o.flipV = true;
  s.addShape(S.line, o);
};
const bullets = (s, items, x, y, w, h, size = 15) => s.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: 8 } })),
  { x, y, w, h, fontSize: size, color: NAVY, valign: 'top', margin: 0, isTextBox: true });
const label = (s, t, x, y, w, color = MUTED, size = 12, align = 'left') => s.addText(t, { x, y, w, h: 0.3, fontSize: size, color, margin: 0, align, isTextBox: true });

// ---------- screenshots (captured from the running app by capture.mjs) ----------
const SHOTS = path.resolve(__dirname, 'shots');
const pngSize = (f) => { const b = fs.readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
/** Framed screenshot; give width OR height, the other follows the image's aspect ratio. Returns drawn size. */
function shot(s, file, x, y, { w, h }) {
  const full = path.join(SHOTS, file);
  const { w: iw, h: ih } = pngSize(full);
  const W = w ?? (h * iw) / ih; const H = h ?? (w * ih) / iw;
  s.addShape(S.rect, { x, y, w: W, h: H, fill: { color: WHITE }, line: { color: LINE, width: 1 }, shadow: { type: 'outer', color: '000000', opacity: 0.14, blur: 8, offset: 2, angle: 90 } });
  s.addImage({ path: full, x: x + 0.03, y: y + 0.03, w: W - 0.06, h: H - 0.06 });
  return { w: W, h: H };
}
const caption = (s, t, x, y, w) => s.addText(t, { x, y, w, h: 0.3, fontSize: 12, color: MUTED, italic: true, margin: 0, isTextBox: true });

// 1 ─ Title
{
  n++;
  const s = pres.addSlide({ masterName: 'DARK' });
  s.addText('CareQ', { placeholder: 'title' });
  s.addText('Patients skip the waiting room. Clinic teams run the day. Real-life interruptions handled.', { x: 0.7, y: 2.7, w: 7.4, h: 0.9, fontSize: 20, color: 'F8CEE0', margin: 0, isTextBox: true });
  s.addText('Agentic AI & Skills Hackathon  ·  Project Brief #13  ·  Clinic Appointment Queue, Lab Report & Medicine Reminder App', { x: 0.7, y: 4.5, w: 8.6, h: 0.5, fontSize: 13, color: 'E9A8C4', margin: 0, isTextBox: true });
  s.addShape(S.ellipse, { x: 8.0, y: 0.5, w: 1.5, h: 1.5, fill: { color: BLUE }, line: { color: BLUE } });
  s.addText('Q', { x: 8.0, y: 0.5, w: 1.5, h: 1.5, align: 'center', valign: 'middle', fontSize: 64, bold: true, color: WHITE, fontFace: 'Cambria', margin: 0, isTextBox: true });
  s.addNotes('Hi, I am presenting CareQ, a solo build for Project 13. It is two portals behind one secure login: one for patients and one for doctors and nurses. In the next few minutes I will show the product, then the architecture and design decisions behind each of the ten requirements, and then a live demo with the voice-over explaining what happens behind the scenes.');
}

// 2 ─ Problem & product
{
  const s = content('The problem and the product', null, 'Patients sit for hours because consultations run late, and elderly patients forget follow-up tests and pill timings. CareQ is two portals. Patients get the live queue, medicines, lab results and their own record. Doctors and nurses get queue control, patient charts and lab entry. On top of that it handles real clinic life: a doctor going on rounds or to lunch, and genuine emergencies jumping the queue safely.');
  box(s, 0.5, 1.25, 4.0, 1.2, 'Crowded waiting rooms, hours lost, nobody knows when their turn is.', { fill: 'FDECE9', line: 'FDECE9', size: 15, align: 'left', color: NAVY });
  box(s, 0.5, 2.6, 4.0, 1.2, 'Elderly patients forget lab follow-ups and daily medicine timings at home.', { fill: 'FDECE9', line: 'FDECE9', size: 15, align: 'left', color: NAVY });
  box(s, 0.5, 3.95, 4.0, 1.0, 'Doctors go on rounds, eat, get called to emergencies, and waits silently become wrong.', { fill: 'FDECE9', line: 'FDECE9', size: 15, align: 'left', color: NAVY });
  s.addText('Two portals, one secure login', { x: 4.9, y: 1.2, w: 4.6, h: 0.4, fontSize: 18, bold: true, color: BLUE, margin: 0, isTextBox: true });
  [['1', 'Patient portal', 'Live queue and wait, medicines, lab reports, my record'],
   ['2', 'Doctor and nurse portal', 'Queue control, patient charts, vitals, notes, prescriptions, lab entry'],
   ['3', 'Real life built in', 'Doctor-away alerts with reasons, safe emergency triage']].forEach(([num, h, d], i) => {
    const y = 1.75 + i * 1.15;
    s.addShape(S.ellipse, { x: 4.9, y, w: 0.6, h: 0.6, fill: { color: TEAL }, line: { color: TEAL } });
    s.addText(num, { x: 4.9, y, w: 0.6, h: 0.6, align: 'center', valign: 'middle', fontSize: 18, bold: true, color: WHITE, margin: 0, isTextBox: true });
    s.addText([{ text: h, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 13, color: MUTED } }], { x: 5.7, y: y - 0.05, w: 3.8, h: 0.85, color: NAVY, margin: 0, valign: 'top', isTextBox: true });
  });
}

// 3 ─ Architecture
{
  const s = content('System architecture', 'Overview', 'Postgres is the single source of truth. Debezium turns row changes into Kafka events, so events can never disagree with the database. The stream processor keeps Redis fresh and publishes notifications, and the BFF pushes them to the right person over a WebSocket. Every request carries a signed token that each service verifies itself.');
  box(s, 0.4, 1.3, 1.9, 2.6, '', { fill: BG, line: LINE });
  label(s, 'Expo app', 0.5, 1.35, 1.7, BLUE, 12);
  ['Patient MFEs', 'Clinic MFEs', 'Login + shell'].forEach((t, i) => box(s, 0.55, 1.75 + i * 0.7, 1.6, 0.55, t, { fill: WHITE, line: LINE, size: 12 }));
  box(s, 2.75, 2.2, 1.1, 0.8, 'BFF\nGraphQL · WS', { fill: BLUE, color: WHITE, size: 12, bold: true });
  box(s, 4.3, 1.3, 1.4, 0.75, 'core-api\n+ auth', { fill: SOFT, bold: true });
  box(s, 4.3, 2.35, 1.4, 0.6, 'Redis cache', { fill: 'FDECE9', line: 'FDECE9' });
  box(s, 4.3, 3.3, 1.4, 0.75, 'lab-service', { fill: SOFT, bold: true });
  box(s, 6.2, 1.3, 1.3, 0.75, 'PostgreSQL', { fill: TEAL, color: WHITE, bold: true });
  box(s, 6.2, 3.3, 1.3, 0.75, 'MongoDB', { fill: TEAL, color: WHITE, bold: true });
  box(s, 8.0, 1.3, 1.5, 2.75, 'Kafka\n(Redpanda)\n\ntokens CDC\navailability CDC\nlab.results\nnotifications', { fill: NAVY, color: WHITE, size: 12 });
  box(s, 4.3, 4.45, 5.2, 0.6, 'stream-processor: invalidate cache · compute waits · alert patients and staff', { fill: SOFT, size: 12, bold: true });
  arrow(s, 2.3, 2.6, 2.75, 2.6); arrow(s, 3.85, 2.45, 4.3, 1.7); arrow(s, 3.85, 2.95, 4.3, 3.65);
  arrow(s, 5.0, 2.05, 5.0, 2.35); arrow(s, 5.7, 1.68, 6.2, 1.68); arrow(s, 5.7, 3.68, 6.2, 3.68);
  arrow(s, 7.5, 1.68, 8.0, 1.68, CORAL); label(s, 'CDC', 7.55, 1.38, 0.5, CORAL, 11);
  arrow(s, 8.75, 4.05, 8.75, 4.45); arrow(s, 4.3, 4.75, 3.3, 4.75); arrow(s, 3.3, 4.75, 3.3, 3.0);
  label(s, 'push', 2.5, 3.65, 0.7, MUTED, 11, 'right');
}

// 4 ─ Patient portal
{
  const s = content('Patient portal', null, 'This is what a patient sees. Their token, how many people are ahead, an honest wait estimate, and when to leave home. Text can be enlarged, the app can read the status aloud, and it works in English, Malayalam and Hindi. Other patients show only as first name and initial, so privacy is built in.');
  shot(s, 'patient-queue.png', 0.5, 1.2, { w: 5.9 });
  bullets(s, ['Live position, estimated wait and "leave home in X min"', 'Read aloud, larger text, English / Malayalam / Hindi, light or dark', 'Other patients shown as "Sara T." only', 'Live alerts: your turn, doctor delays, report ready'], 6.7, 1.3, 2.9, 3.4, 14);
}

// 4b ─ Booking by health problem
{
  const s = content('Booking starts with the problem', null, 'A patient does not have to know which doctor to see. Booking first asks what is wrong, with the emergency button above everything else. The app then suggests the matching doctors, shows what each one treats, whether they are on a break, and their live waiting list, and the patient chooses. The suggestions are fixed, readable rules, not a diagnosis and not AI.');
  shot(s, 'crops/booking.png', 0.5, 1.2, { w: 5.7 });
  bullets(s, ['"What is your health problem?" with emergency first', 'Suggested doctors with speciality and best match', 'Each shows breaks and the live waiting list', 'Fixed rules, not a diagnosis; "not sure" shows every doctor'], 6.45, 1.3, 3.1, 3.6, 14);
}

// 5 ─ Patient portal: more screens
{
  const s = content('Medicines, labs and my record', null, 'Medicines are grouped by morning, afternoon and night with one-tap check-ins and refill warnings. Lab reports come with a plain-language summary and highlight out-of-range values with one-tap follow-up booking. My Record shows vitals, doctor visit summaries and, importantly, who has viewed the record.');
  [['patient-medicines.png', 'Daily schedule and refill alerts'], ['patient-labs.png', 'Plain-language lab summaries'], ['patient-record.png', 'Vitals, notes, who viewed my record']].forEach(([f, c], i) => {
    const x = 0.5 + i * 3.05;
    shot(s, f, x, 1.3, { w: 2.9 });
    caption(s, c, x, 3.25, 2.9);
  });
  bullets(s, ['Reminders at 08:00, 14:00 and 21:00 on the phone app', 'Out-of-range results offer one-tap follow-up booking', 'Patients can see every clinician who opened their record'], 0.5, 3.85, 9, 1.3, 14);
}

// 5b ─ Accessible by design
{
  const s = content('Built for every patient', null, 'Older patients and people who read Malayalam or Hindi are the ones most likely to be stuck in a waiting room. Text can be enlarged, the screen can be read aloud, and patient and staff screens are available in English, Malayalam and Hindi. There is a light and a dark mode. Malayalam speech needs a browser that has a Malayalam voice, such as Microsoft Edge; the app says so when it cannot speak. The translations are machine-assisted and still need a native speaker to check them.');
  shot(s, 'patient-malayalam.png', 0.5, 1.2, { w: 4.45 });
  shot(s, 'patient-dark.png', 5.05, 1.2, { w: 4.45 });
  caption(s, 'The same screen in Malayalam', 0.5, 4.05, 4.45);
  caption(s, 'Dark mode', 5.05, 4.05, 4.45);
  bullets(s, ['Text size, read aloud and voice alerts', 'English, Malayalam and Hindi (translations to be reviewed by native speakers)', 'Light and dark mode; Malayalam voice needs a browser that has one, e.g. Edge'], 0.5, 4.4, 9, 0.9, 12);
}

// 6 ─ Clinic portal
{
  const s = content('Doctor and nurse portal', null, 'Clinic staff sign in with a staff ID and password. Queue control shows every doctor live. A doctor acts only on their own queue and a nurse only on the doctors they are assigned to; other queues are view only. Nurses also register walk-ins. Patient charts let nurses record vitals and enter lab results, and doctors also write notes and prescribe. Everything a clinician reads or writes is logged.');
  shot(s, 'crops/staffq.png', 0.5, 1.2, { w: 4.45 });
  shot(s, 'crops/chart.png', 5.15, 1.2, { w: 4.35 });
  caption(s, 'Queue control: live queues, doctor status, emergencies', 0.5, 4.85, 4.45);
  caption(s, 'Patient chart: vitals, notes, prescriptions, labs', 5.15, 4.3, 4.35);
  bullets(s, ['Own queue or assigned doctors only; all audit-logged'], 5.15, 4.7, 4.3, 0.4, 13);
}

// 6b ─ Front desk: new patients and forgotten PINs
{
  const s = content('New patients and forgotten PINs', null, 'Accounts are not self-service. A nurse registers a new patient and the app creates a card number and a PIN, shown once. Only a hash of the PIN is stored, so nobody can read it back. If a patient forgets it, the sign-in screen tells them to visit the desk. The nurse checks the patient card and a photo ID, then issues a new PIN. The old one stops working, any lockout is lifted, and the reset is logged where the patient can see it.');
  shot(s, 'crops/register.png', 0.5, 1.15, { h: 3.5 });
  bullets(s, ['Nurse-only registration; PIN generated and shown once', 'Forgot PIN: front desk checks card and photo ID', 'New PIN replaces the old and lifts a lockout', 'Every registration and reset is audit-logged'], 6.0, 1.3, 3.5, 3.3, 14);
  const steps = ['Patient taps "Forgot your PIN?"', 'Desk checks identity', 'Nurse resets PIN', 'Patient signs in'];
  steps.forEach((t, i) => {
    const x = 0.5 + i * 2.3;
    box(s, x, 4.85, 2.1, 0.5, t, { fill: i === 3 ? TEAL : SOFT, color: i === 3 ? WHITE : NAVY, size: 11, bold: i === 3 });
    if (i < 3) arrow(s, x + 2.1, 5.1, x + 2.3, 5.1);
  });
}

// 7 ─ Doctor availability
{
  const s = content('When the doctor steps away', null, 'In real life a doctor goes on rounds, takes lunch or is pulled into an emergency. The doctor, or a nurse assigned to that doctor, marks it in two taps: now or scheduled, with a reason and an optional note. Waiting patients immediately see a banner with the reason, the expected return and who updated it, their wait times include the absence, and they get a notification. When the doctor is back they are told again.');
  shot(s, 'crops/away.png', 0.5, 1.2, { w: 5.6 });
  bullets(s, ['Rounds, break, meal, emergency, surgery, meeting', 'Doctor, or an assigned nurse, sets it now or schedules it', 'Waits include the time away; "call next" is blocked', 'Patients are told why, when back, and who updated it'], 6.7, 1.3, 2.9, 3.4, 13);
  const steps = ['Nurse or doctor sets break', 'Postgres + CDC', 'Stream processor', 'Every waiting patient alerted'];
  steps.forEach((t, i) => {
    const x = 0.5 + i * 2.3;
    box(s, x, 4.55, 2.1, 0.55, t, { fill: i === 3 ? TEAL : SOFT, color: i === 3 ? WHITE : NAVY, size: 12, bold: i === 0 || i === 3 });
    if (i < 3) arrow(s, x + 2.1, 4.82, x + 2.3, 4.82);
  });
}

// 8 ─ Emergency booking
{
  const s = content('Emergency booking, done safely', null, 'The emergency button is the first thing a patient sees when booking, and every doctor is offered, best match first, so nobody is stuck if one is away. A patient can mark a visit as an emergency, but only by choosing one of ten recognised red-flag reasons, ticking a confirmation, and after a clear notice to call 108 if life is in danger. Immediate cases are ranked ahead of urgent ones. The doctor concerned and their assigned nurses get an instant alert and can confirm the emergency or move the patient back to the regular queue. Patients are limited to two emergency requests a day, and other patients only ever see the word priority, never the reason.');
  shot(s, 'crops/emerg.png', 0.4, 1.15, { h: 3.9 });
  shot(s, 'crops/staffem.png', 3.95, 1.15, { h: 3.9 });
  s.addText('Fixed medical reasons, no free text', { x: 6.3, y: 1.2, w: 3.4, h: 0.35, fontSize: 15, bold: true, color: BLUE, margin: 0, isTextBox: true });
  bullets(s, ['Immediate: chest pain, breathing, stroke, collapse, heavy bleeding, severe allergy', 'Urgent: infant fever, serious injury, pregnancy emergency, blood-sugar crisis', '"Call 108" notice and a confirmation tick', 'That doctor\'s team alerted live: confirm or downgrade', 'Every doctor offered, best match first', 'Max 2 per patient per day; every decision logged', 'Others see "priority", never the reason'], 6.3, 1.65, 3.35, 3.6, 12);
}

// 9 ─ Front end
{
  const s = content('One codebase, role-based micro-frontends', 'Req 1 · 2', 'The shell is an Expo React Native app using react-native-web, so web, iOS and Android come from one codebase. After login it shows only the micro-frontends for the user role. Each section is its own package and talks to the others only through a small SDK, so it can be owned and built separately. Screen transitions are GPU-friendly and respect reduced-motion settings, screens use skeletons and a stale-while-revalidate cache, and the production build paints in under 150 milliseconds on localhost.');
  box(s, 0.5, 1.25, 4.6, 0.7, 'Shell (Expo): login, role-based navigation, toasts', { fill: BLUE, color: WHITE, bold: true, size: 13 });
  [['Queue', 'patient'], ['Medicines', 'patient'], ['Labs', 'patient'], ['Records', 'both'], ['Clinic queue', 'staff']].forEach(([a, b], i) => {
    const x = 0.5 + (i % 3) * 1.55; const y = 2.3 + Math.floor(i / 3) * 0.95;
    box(s, x, y, 1.4, 0.8, `${a}\n(${b})`, { fill: b === 'staff' ? 'FDECE9' : SOFT, size: 12 });
  });
  arrow(s, 2.8, 1.95, 2.8, 2.3);
  box(s, 0.5, 4.3, 4.6, 0.65, 'mfe-sdk: GraphQL client · auth · WebSocket push · motion · UI kit', { fill: BG, line: LINE, size: 12 });
  bullets(s, ['One codebase: run on web and an Android phone; iOS builds, not yet run on a device', 'Role-based registry: patient and clinician see different MFEs', 'MFEs share only the SDK; no MFE imports another', 'Smooth transitions, skeleton loading, instant revisits', 'Accessibility: text size, read aloud, EN / ML / HI, dark mode'], 5.4, 1.3, 4.2, 3.7, 13);
}

// 10 ─ BFF
{
  const s = content('Backend for Frontend: GraphQL + push', 'Req 3', 'The BFF aggregates core-api and lab-service behind one GraphQL schema so each screen needs one round trip. It forwards the caller signed token so each service enforces permissions itself. A WebSocket channel carries real-time notifications and takes the identity from the verified token, so a patient can never subscribe to someone else alerts. Emergency alerts go only to the doctor concerned and their assigned nurses.');
  s.addShape(S.roundRect, { x: 0.5, y: 1.25, w: 5.0, h: 3.5, fill: { color: NAVY }, line: { color: NAVY }, rectRadius: 0.08 });
  s.addText([
    { text: 'mutation {', options: { breakLine: true } },
    { text: '  setAvailability(doctorId: 1,', options: { breakLine: true } },
    { text: '    reason: "rounds", minutes: 30) {', options: { breakLine: true } },
    { text: '    id endsAt setBy }', options: { breakLine: true } },
    { text: '  takeToken(doctorId: 1,', options: { breakLine: true } },
    { text: '    emergencyReason: "chest_pain") {', options: { breakLine: true } },
    { text: '    number triageStatus }', options: { breakLine: true } },
    { text: '}' },
  ], { x: 0.7, y: 1.4, w: 4.6, h: 3.2, fontFace: 'Courier New', fontSize: 14, color: 'F5C6E8', valign: 'top', margin: 0, isTextBox: true });
  bullets(s, ['One round trip per screen', 'Login mutation issues a signed token; forwarded to services', 'Each service re-checks role and ownership (defence in depth)', 'WebSocket identity comes from the token, never the client', 'Helmet, rate limits (stricter on login), PHI-safe logs'], 5.8, 1.3, 3.8, 3.5, 13);
}

// 11 ─ Data
{
  const s = content('Polyglot data and caching', 'Req 4 · 5', 'Each store does what it is best at. Postgres holds relational, transactional data and is the CDC source. That now includes staff and nurse assignments, vitals, visit notes, doctor availability and the audit log. MongoDB holds variable-shape lab documents and medication check-ins. Redis serves queue views in sub-millisecond time, holds login lockout counters, and is invalidated by CDC events.');
  const cards = [
    ['PostgreSQL', TEAL, ['Patients, staff, nurse assignments', 'Tokens with triage fields, prescriptions', 'Vitals, visit notes, availability', 'Append-only audit log; CDC source']],
    ['MongoDB', BLUE, ['Lab report documents (variable panels)', 'Reference-range flags + plain summary', 'Daily medication check-ins', 'Append-heavy, schema-flexible']],
    ['Redis', CORAL, ['Queue view cache (15 s TTL)', 'Doctor list cache (60 s)', 'Consult-time moving average', 'Login lockout counters']],
  ];
  cards.forEach(([t, c, items], i) => {
    const x = 0.5 + i * 3.05;
    s.addShape(S.roundRect, { x, y: 1.25, w: 2.85, h: 3.6, fill: { color: BG }, line: { color: LINE }, rectRadius: 0.08, shadow: { type: 'outer', color: '000000', opacity: 0.1, blur: 6, offset: 2, angle: 90 } });
    s.addShape(S.ellipse, { x: x + 0.2, y: 1.4, w: 0.5, h: 0.5, fill: { color: c }, line: { color: c } });
    s.addText(t, { x: x + 0.85, y: 1.4, w: 1.9, h: 0.5, fontSize: 18, bold: true, color: NAVY, valign: 'middle', margin: 0, isTextBox: true });
    bullets(s, items, x + 0.2, 2.1, 2.5, 2.6, 13);
  });
}

// 11b ─ Real databases, real rows
{
  const s = content('Real data in real databases', 'Req 5', 'The full stack runs with real PostgreSQL and MongoDB, both in GitHub Actions on every push and in a GitHub Codespace for the demo. These rows are what PostgreSQL returned in the automated run that builds the Codespace. In the Codespace I open the database viewer, book a token in the app, refresh the table and show the new row. The public demo link is different: it runs in the browser with no database.');
  const cell = (r, i, widths) => r.map((c, j) => ({ text: c, options: { bold: i === 0, color: i === 0 ? WHITE : NAVY, fill: { color: i === 0 ? NAVY : i % 2 ? WHITE : BG }, fontSize: 11, align: j === 0 ? 'center' : 'left' } }));
  label(s, 'SELECT id, name, card_number FROM patients', 0.5, 1.2, 4.4, BLUE, 12);
  const patients = [['id', 'name', 'card_number'], ['1', 'Lakshmi Devi', 'CQ-1001'], ['2', 'Ramesh Kumar', 'CQ-1002'], ['3', 'Sara Thomas', 'CQ-1003'], ['4', 'Arjun Menon', 'CQ-1004'], ['5', 'Fatima Beevi', 'CQ-1005']];
  s.addTable(patients.map((r, i) => cell(r, i)), { x: 0.5, y: 1.55, w: 4.2, colW: [0.6, 2.2, 1.4], rowH: 0.3, border: { type: 'solid', color: LINE, pt: 0.75 }, margin: [0, 0.08, 0, 0.08], valign: 'middle' });
  label(s, 'SELECT id, doctor_id, patient_id, status FROM tokens', 5.1, 1.2, 4.4, BLUE, 12);
  const tokens = [['id', 'doctor_id', 'patient_id', 'status'], ['1', '1', '2', 'in_consult'], ['2', '1', '3', 'waiting'], ['3', '1', '4', 'waiting'], ['4', '1', '5', 'waiting'], ['5', '2', '5', 'in_consult']];
  s.addTable(tokens.map((r, i) => cell(r, i)), { x: 5.1, y: 1.55, w: 4.4, colW: [0.6, 1.1, 1.1, 1.6], rowH: 0.3, border: { type: 'solid', color: LINE, pt: 0.75 }, margin: [0, 0.08, 0, 0.08], valign: 'middle' });
  bullets(s, ['Codespaces: one click starts every database, service and the app', 'Database viewers on private ports: PostgreSQL (8085), MongoDB (8086)', 'The public demo link runs entirely in the browser and uses no database'], 0.5, 3.95, 9, 1.2, 14);
}

// 12 ─ Streaming + CDC
{
  const s = content('Event streaming and CDC', 'Req 6', 'A staff action writes only to Postgres. Debezium captures the change from the write-ahead log and publishes it to Kafka. The stream processor invalidates the cache, updates the average consult time, and publishes notifications. We capture two tables: the queue tokens and the doctor availability. The same path carries doctor-delay messages and emergency alerts. Breaks that start or expire on their own cause no write, so a timer polls for those.');
  const steps = ['Staff taps\nan action', 'PostgreSQL\ntokens, availability', 'Debezium\n(WAL CDC)', 'Kafka topics\nclinic.public.*', 'stream-\nprocessor', 'BFF → WebSocket\n→ right people'];
  const w = 1.4, gap = 0.12;
  steps.forEach((t, i) => {
    const x = 0.5 + i * (w + gap);
    box(s, x, 1.4, w, 1.0, t, { fill: i === 3 ? NAVY : i === 5 ? TEAL : SOFT, color: i === 3 || i === 5 ? WHITE : NAVY, size: 12, bold: i % 2 === 0 });
    if (i < steps.length - 1) arrow(s, x + w, 1.9, x + w + gap, 1.9);
  });
  bullets(s, ['Postgres is the single source of truth; events are derived, never dual-written', 'Queue changes: "3 patients ahead of you", your turn', 'Doctor away or back: reason, return time, new wait for every waiting patient', 'Emergency booked: alert to that doctor\'s team only; outcome back to the patient', 'Idempotent consumers; a 20-second poll catches breaks that start or expire by themselves'], 0.5, 2.8, 9, 2.3, 14);
}

// 13 ─ Security & roles
{
  const s = content('Secure sign-in and role-based access', null, 'Patients sign in with their card number and a separate card PIN. Using the card number alone would be weak because it is printed and shared. Doctors and nurses use a staff ID and password. Secrets are hashed with scrypt, sessions are signed tokens that expire, and five wrong attempts lock the account. Every service checks the token and the role, so hiding a button is never the only protection. Every clinician read or write is audit-logged and patients can see who looked at their record.');
  const Y = '✓';
  const rows = [['Action', 'Patient', 'Nurse', 'Doctor'], ['Own queue, medicines, labs, record', Y, '', ''], ['Join queue / emergency booking', Y, '', ''], ['Call next, no-show', '', 'assigned doctors', 'own queue'], ['Register walk-ins', '', 'assigned doctors', ''], ['New patients, PIN reset', '', Y, ''], ['Open any patient chart', '', Y, Y], ['Vitals and lab entry', '', Y, Y], ['Notes and prescriptions', '', '', Y], ['Doctor away / back', '', 'assigned doctors', 'self'], ['Who viewed my record', Y, '', Y]];
  s.addTable(rows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0, color: i === 0 ? WHITE : NAVY, fill: { color: i === 0 ? NAVY : i % 2 ? WHITE : BG }, fontSize: 11, align: j === 0 ? 'left' : 'center' } }))),
    { x: 0.5, y: 1.25, w: 5.6, colW: [2.6, 0.8, 1.2, 1.0], rowH: 0.33, border: { type: 'solid', color: LINE, pt: 0.75 }, margin: [0, 0.08, 0, 0.08], valign: 'middle' });
  bullets(s, ['Patient: card number + PIN; staff: ID + password', 'scrypt hashes, signed expiring tokens, lockout after 5 tries', 'Every service re-checks role and ownership', 'Audit log of every clinician read and write', 'Other patients shown as "Sara T."'], 6.4, 1.3, 3.2, 3.6, 13);
}

// 14 ─ Code review & security scans
{
  const s = content('Automated review and security scans', 'Req 7', 'Every pull request runs ESLint with security rules, unit tests, CodeQL, Semgrep, Gitleaks, Trivy for dependencies and infrastructure misconfiguration, and dependency review. An AI review comment is wired in and runs once an API key is configured. Dependabot keeps dependencies current. On every push to main the full stack is started with real databases and 82 sign-in, permission, availability, emergency and notification checks are run against it. A separate script clicks every button in a browser, 87 checks.');
  const stages = ['Pull request', 'ESLint +\nsecurity rules', 'Unit tests', 'CodeQL\nSemgrep', 'Gitleaks\nTrivy', 'AI review\n(needs key)', 'Merge'];
  stages.forEach((t, i) => {
    const x = 0.5 + i * 1.3;
    s.addShape(S.chevron, { x, y: 1.35, w: 1.35, h: 0.95, fill: { color: i === 0 || i === 6 ? NAVY : i % 2 ? BLUE : TEAL }, line: { color: WHITE } });
    s.addText(t, { x: x + 0.34, y: 1.35, w: 0.86, h: 0.95, align: 'center', valign: 'middle', fontSize: 9, bold: true, color: WHITE, margin: 0, isTextBox: true });
  });
  [['Code quality', 'ESLint, 39 unit tests, pull request checks'], ['Vulnerabilities', 'CodeQL, Semgrep, Trivy, Dependabot'], ['Secrets', 'Gitleaks + Trivy secret scan'], ['Behaviour', '82 checks on the real stack; 87 button checks in a browser']].forEach(([h, d], i) => {
    const x = 0.5 + (i % 2) * 4.6, y = 2.8 + Math.floor(i / 2) * 1.15;
    box(s, x, y, 4.4, 0.95, '', { fill: BG, line: LINE });
    s.addText([{ text: h, options: { bold: true, fontSize: 15, color: BLUE, breakLine: true } }, { text: d, options: { fontSize: 13, color: NAVY } }], { x: x + 0.2, y, w: 4.0, h: 0.95, valign: 'middle', margin: 0, isTextBox: true });
  });
}

// 15 ─ Observability
{
  const s = content('Observability and alerting', 'Req 8', 'Logs are structured JSON with patient identity redacted and flow through Promtail into Loki. Prometheus scrapes metrics from every service, including login attempts and denied requests. Grafana shows traffic, latency, cache hit ratio, CDC throughput and consumer lag. Alertmanager notifies a webhook. The automated run stops Debezium and checks that the CDC stalled alert fires.');
  [['Logs', 'JSON → Promtail → Loki', BLUE], ['Metrics', 'Prometheus: RED, cache, CDC lag, auth', TEAL], ['Dashboards', 'Grafana: Clinic Operations', NAVY], ['Alerts', 'Alertmanager → webhook', CORAL]].forEach(([h, d, c], i) => {
    const x = 0.5 + i * 2.3;
    box(s, x, 1.3, 2.1, 1.1, '', { fill: c, line: c });
    s.addText([{ text: h, options: { bold: true, fontSize: 16, breakLine: true } }, { text: d, options: { fontSize: 12 } }], { x: x + 0.1, y: 1.3, w: 1.9, h: 1.1, align: 'center', valign: 'middle', color: WHITE, margin: 0, isTextBox: true });
  });
  s.addText('Alerts that matter to the clinic', { x: 0.5, y: 2.75, w: 9, h: 0.4, fontSize: 16, bold: true, color: NAVY, margin: 0, isTextBox: true });
  bullets(s, ['LabReportDeliveryStalled: results uploaded but no "Report Ready" delivered (the brief\'s stall case)', 'TokenCdcPipelineStalled: tokens changing, no CDC events processed', 'ConsumerLagHigh · EventHandlingFailures · ServiceDown · HighErrorRate · SlowQueueApi'], 0.5, 3.2, 9, 1.8, 14);
}

// 16 ─ Deployment & autoscaling
{
  const s = content('Deployment and peak-hour auto-scaling', 'Req 9', 'This is the theory slide for deployment. Everything runs on Kubernetes across three availability zones. Stateless services scale on CPU and request rate. The stream processors scale on Kafka consumer lag using KEDA. Clinic traffic peaks in the morning, so we pre-scale before opening hours and shed non-critical load first.');
  box(s, 0.4, 1.25, 1.3, 0.7, 'Patients\n& staff', { fill: BG, line: LINE });
  box(s, 2.0, 1.25, 1.5, 0.7, 'CDN + WAF', { fill: SOFT });
  box(s, 3.8, 1.25, 1.7, 0.7, 'Gateway: TLS,\nrate limit, JWT', { fill: SOFT });
  arrow(s, 1.7, 1.6, 2.0, 1.6); arrow(s, 3.5, 1.6, 3.8, 1.6);
  s.addShape(S.roundRect, { x: 0.4, y: 2.2, w: 5.1, h: 2.9, fill: { color: WHITE }, line: { color: BLUE, width: 1.25, dashType: 'dash' }, rectRadius: 0.1 });
  label(s, 'Kubernetes cluster · 3 availability zones', 0.55, 2.25, 4.8, BLUE, 12);
  [['BFF pods', 'HPA: CPU + req/s'], ['core-api pods', 'HPA: CPU + p95'], ['lab-service pods', 'HPA: CPU'], ['stream-processor', 'KEDA: Kafka lag']].forEach(([a, b], i) => {
    box(s, 0.6 + (i % 2) * 2.4, 2.65 + Math.floor(i / 2) * 1.2, 2.2, 1.0, `${a}\n${b}`, { fill: i === 3 ? TEAL : SOFT, color: i === 3 ? WHITE : NAVY, size: 12 });
  });
  arrow(s, 4.65, 1.95, 4.65, 2.2);
  bullets(s, ['Pre-scale at 07:30, then HPA on request rate', 'Redis serves queue reads: target ≥ 90% hit rate', 'PgBouncer + read replicas for reports', 'Circuit breakers, timeouts, bulkheads', 'Load shedding: billing before queue', 'Managed Postgres, Mongo, Kafka (RF=3)'], 5.8, 1.3, 3.8, 3.8, 13);
}

// 17 ─ Multi-region HA
{
  const s = content('Multi-region high availability', 'Req 9', 'Region A is primary and Region B is a warm standby. Stateless tiers run active-active behind health-checked DNS. Postgres replicates asynchronously and is promoted on failover. Kafka is mirrored, and Redis is rebuilt from a CDC snapshot because it is only a cache.');
  box(s, 3.3, 1.2, 3.4, 0.55, 'Global DNS · latency + health routing', { fill: NAVY, color: WHITE, size: 12, bold: true });
  [['Region A: primary', 0.5], ['Region B: warm standby', 5.3]].forEach(([t, x], i) => {
    s.addShape(S.roundRect, { x, y: 2.05, w: 4.2, h: 2.1, fill: { color: BG }, line: { color: i ? LINE : BLUE, width: 1.5 }, rectRadius: 0.1 });
    label(s, t, x + 0.15, 2.1, 3.8, i ? MUTED : BLUE, 13);
    box(s, x + 0.2, 2.5, 1.8, 0.65, 'K8s cluster', { fill: SOFT });
    box(s, x + 2.2, 2.5, 1.8, 0.65, i ? 'Postgres replica' : 'Postgres primary', { fill: TEAL, color: WHITE });
    box(s, x + 0.2, 3.3, 1.8, 0.65, i ? 'Kafka B' : 'Kafka A', { fill: NAVY, color: WHITE });
    box(s, x + 2.2, 3.3, 1.8, 0.65, 'Mongo replica set', { fill: SOFT });
  });
  arrow(s, 4.7, 1.75, 2.6, 2.05); arrow(s, 5.3, 1.75, 7.4, 2.05);
  arrow(s, 4.7, 2.85, 5.3, 2.85, CORAL); label(s, 'async', 4.55, 2.45, 0.9, CORAL, 11, 'center');
  [['RPO ≤ 1 min', 0.5], ['RTO ≤ 10 min', 3.6], ['Quarterly game-day', 6.7]].forEach(([t, x]) => {
    box(s, x, 4.4, 2.8, 0.65, t, { fill: SOFT, size: 15, bold: true, color: BLUE });
  });
}

// 18 ─ Legacy integration
{
  const s = content('Integrating the legacy hospital system', 'Req 10', 'The hospital runs an older Java system speaking HL7 version 2. We never touch it directly. An integration service acts as an anti-corruption layer and talks to an on-prem agent through an outbound-only mutual-TLS tunnel. The agent translates between JSON and HL7: scheduling messages for appointments, ADT for arrivals, and ORU for lab results. An outbox with retries and a dead-letter queue means a hospital outage never loses messages.');
  box(s, 0.4, 1.2, 3.0, 1.9, '', { fill: BG, line: LINE });
  label(s, 'CareQ cloud', 0.55, 1.25, 2.7, BLUE, 12);
  box(s, 0.55, 1.6, 2.7, 0.65, 'Integration service (anti-corruption layer)', { fill: BLUE, color: WHITE, size: 11 });
  box(s, 0.55, 2.4, 2.7, 0.55, 'Outbox · retry · DLQ · Kafka', { fill: SOFT, size: 11 });
  box(s, 3.8, 1.5, 2.2, 1.2, 'On-prem agent\nMirth / HAPI / Camel\noutbound-only mTLS', { fill: TEAL, color: WHITE, size: 11 });
  box(s, 6.4, 1.2, 3.2, 1.9, '', { fill: BG, line: LINE });
  label(s, 'Hospital (Java / HL7 v2)', 6.55, 1.25, 2.9, MUTED, 12);
  box(s, 6.55, 1.6, 2.9, 0.65, 'Hospital Management System', { fill: SOFT, size: 11 });
  box(s, 6.55, 2.4, 2.9, 0.55, 'Lab Information System', { fill: SOFT, size: 11 });
  arrow(s, 3.4, 2.1, 3.8, 2.1); arrow(s, 6.0, 2.1, 6.4, 2.1);
  const rows = [['Data', 'Direction', 'HL7 message'], ['Appointments', 'CareQ → HMS', 'SIU^S12'], ['Arrival / registration', 'HMS → CareQ', 'ADT^A04'], ['Lab results', 'LIS → CareQ', 'ORU^R01 → Report Ready']];
  s.addTable(rows.map((r, i) => r.map((c) => ({ text: c, options: { bold: i === 0, color: i === 0 ? WHITE : NAVY, fill: { color: i === 0 ? NAVY : i % 2 ? WHITE : BG }, fontSize: 12 } }))),
    { x: 0.4, y: 3.35, w: 5.6, colW: [1.9, 1.5, 2.2], rowH: 0.36, border: { type: 'solid', color: LINE, pt: 0.75 }, margin: [0, 0.08, 0, 0.08], valign: 'middle' });
  bullets(s, ['Idempotency via HL7 control ID', 'Strangler pattern: legacy stays system of record', 'Kill switch to manual desk workflow'], 6.3, 3.35, 3.3, 1.7, 13);
}

// 19 ─ Performance & quality
{
  const s = content('Speed, quality and scaling targets', null, 'These first four numbers are measured. The site is served from a minified, brotli-compressed production build and first paint on localhost is under 150 milliseconds. There are 39 unit tests, 82 end-to-end rule checks and 87 button checks, all passing. The lower section lists the design targets for peak load: a k6 script is included and I will replace these with measured results.');
  [['<150 ms', 'first paint (production build, localhost)'], ['~300 KB', 'JavaScript over the wire (brotli), fonts and images extra'], ['39+82+87', 'unit tests, rule checks and button checks'], ['10', 'requirements: 8 built, 2 designed']].forEach(([big, small], i) => {
    const x = 0.5 + i * 2.3;
    s.addShape(S.roundRect, { x, y: 1.25, w: 2.1, h: 1.7, fill: { color: BG }, line: { color: LINE }, rectRadius: 0.08 });
    s.addText(big, { x, y: 1.35, w: 2.1, h: 0.8, align: 'center', valign: 'middle', fontSize: big.length > 6 ? 24 : 32, bold: true, color: BLUE, fontFace: 'Cambria', margin: 0, isTextBox: true });
    s.addText(small, { x: x + 0.1, y: 2.15, w: 1.9, h: 0.7, align: 'center', valign: 'top', fontSize: 12, color: MUTED, margin: 0, isTextBox: true });
  });
  label(s, 'Measured on the running app. The peak-load figures below are design targets until the k6 test is run.', 0.5, 3.1, 9, MUTED, 11);
  s.addText('Design targets for peak hours', { x: 0.5, y: 3.5, w: 9, h: 0.35, fontSize: 16, bold: true, color: NAVY, margin: 0, isTextBox: true });
  bullets(s, ['300 virtual patients, p95 under 400 ms, cache hit ratio ≥ 90%, database change to patient push under 1 second', 'What breaks first: DB connections (PgBouncer + replicas), hot doctor queue (Redis + partition by doctor), fan-out (scale BFF + consumers on lag)'], 0.5, 3.9, 9, 1.3, 13);
}

// 20 ─ Roadmap / close
{
  n++;
  const s = pres.addSlide({ masterName: 'DARK' });
  s.addText('What comes next', { placeholder: 'title' });
  s.addNotes('With more time: a second sign-in factor and refresh tokens, a FHIR facade over the HL7 integration, appointment slot booking and billing screens, and agentic features such as a queue concierge and automatic rebooking when a doctor runs late. Thank you, now the live demo.');
  s.addText([
    { text: 'Second factor (SMS / TOTP), refresh tokens, per-field encryption', options: { bullet: true, breakLine: true, paraSpaceAfter: 8 } },
    { text: 'FHIR facade on top of the HL7 integration', options: { bullet: true, breakLine: true, paraSpaceAfter: 8 } },
    { text: 'Let patients cancel a token or booking; confirm or undo a no-show', options: { bullet: true, breakLine: true, paraSpaceAfter: 8 } },
    { text: 'Self-service PIN reset by SMS code', options: { bullet: true, breakLine: true, paraSpaceAfter: 8 } },
    { text: 'Appointment slots, billing, SMS and voice reminders', options: { bullet: true, breakLine: true, paraSpaceAfter: 8 } },
    { text: 'Agentic features: queue concierge, auto-rebooking when a doctor runs late', options: { bullet: true } },
  ], { x: 0.7, y: 2.45, w: 8.6, h: 2.05, fontSize: 14, color: 'F8CEE0', valign: 'top', margin: 0, isTextBox: true });
  s.addText('github.com/DawnJoK/CareQ  ·  dawnjok.github.io/CareQ', { x: 0.7, y: 4.65, w: 8.6, h: 0.3, fontSize: 13, color: 'E9A8C4', margin: 0, isTextBox: true });
  s.addText('Thank you. Live demo next.', { x: 0.7, y: 5.05, w: 8.6, h: 0.4, fontSize: 18, bold: true, color: WHITE, margin: 0, isTextBox: true });
}

const out = path.resolve(__dirname, '../../docs/CareQ-Hackathon-Deck.pptx');
(async () => {
  await pres.writeFile({ fileName: out });
  if (applyTheme) await applyTheme(out, THEME);
  const r = await require('./themeify').themeify(out);
  console.log('wrote', out, applyTheme ? '(theme applied)' : '(theme script unavailable)', `- ${r.replaced} colours bound to theme; unmapped hex: ${r.left.join(',') || 'none'}`);
})();
