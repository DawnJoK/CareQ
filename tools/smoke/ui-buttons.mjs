// Clicks every button on every screen, for each role, in headless Chrome and checks that each one does something.
//   node tools/smoke/ui-buttons.mjs        (needs a FRESH backend on :4000, the built site on :8081, Chrome or Edge)
// Also lists any English still on screen in Malayalam. Uses the fictional demo accounts.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEMO_PATIENTS, DEMO_STAFF } from '../../services/common/src/demo-accounts.js';
import { signToken } from '../../services/common/src/auth.js';

const SITE = process.env.SITE || 'http://localhost:8081';
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find((p) => p && fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'careq-ui-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', '--no-first-run', '--disable-gpu', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let targets;
// Chrome's DevTools endpoint only speaks plain HTTP, and only on this machine (loopback).
// nosemgrep
for (let i = 0; i < 40; i++) { try { targets = await (await fetch('http://127.0.0.1:9334/json')).json(); if (targets.length) break; } catch { /* starting */ } await sleep(250); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let seq = 0; const pending = new Map(); const pageErrors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.method === 'Runtime.exceptionThrown') pageErrors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] ?? 'error');
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
};
const cdp = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const run = async (code) => {
  const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'evaluation failed');
  return r.result.result.value;
};

// the value travels as an argument, never as part of the code that runs in the page
const storeToken = async (value) => {
  const page = (await cdp('Runtime.evaluate', { expression: 'window' })).result.result.objectId;
  await cdp('Runtime.callFunctionOn', { objectId: page, functionDeclaration: "function (v) { localStorage.setItem('careq:token', v); }", arguments: [{ value }] });
};

// ---------- helpers that live in the page ----------
const HELPERS = `
window.U = {
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  leaves(text) { return [...document.querySelectorAll('div,span')].filter((e) => e.children.length === 0 && e.textContent.trim() === text); },
  control(el) { while (el && el.parentElement && !(el.getAttribute('role') || el.tabIndex === 0)) el = el.parentElement; return el; },
  async click(text, nth = 0) { const list = this.leaves(text); const n = list[nth < 0 ? list.length + nth : nth]; if (!n) return false; this.control(n).click(); await this.wait(800); return true; },
  async label(name) { const e = document.querySelector('[aria-label="' + name + '"]'); if (!e) return false; e.click(); await this.wait(800); return true; },
  async fill(label, value) { const i = document.querySelector('input[aria-label="' + label + '"],textarea[aria-label="' + label + '"]'); if (!i) return false; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'value').set.call(i, value); i.dispatchEvent(new Event('input', { bubbles: true })); await this.wait(350); return true; },
  has: (s) => document.body.innerText.toLowerCase().includes(s.toLowerCase()),
  active(text, nth = 0) { const n = this.leaves(text)[nth]; return !!n && getComputedStyle(this.control(n)).backgroundColor === 'rgb(194, 37, 107)'; },
  fontOf(text) { const n = this.leaves(text)[0]; return n ? parseFloat(getComputedStyle(n).fontSize) : 0; },
  english() { return [...new Set([...document.querySelectorAll('div,span')].filter((e) => e.children.length === 0).map((e) => e.textContent.trim()).filter((t) => /[A-Za-z]{3}/.test(t)))]; },
};`;

const results = [];
const check = async (name, code) => {
  let ok = false; let detail = '';
  try { ok = !!(await run(code)); } catch (e) { detail = e.message.split('\n')[0]; }
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const load = async (width = 1280) => {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: SITE }); await sleep(1500);
  await run(HELPERS);
};
const signIn = (tab, a, b) => run(`await U.click('${tab}'); await U.fill('${tab === 'Patient' ? 'Card number' : 'Staff ID'}', '${a}'); await U.fill('${tab === 'Patient' ? 'Card PIN' : 'Password'}', '${b}'); await U.click('Sign in'); await U.wait(2000); return true;`);
const signOut = () => run("await U.label('Sign out'); await U.wait(600); return true;");
/** English left on the current screen that is not a name, medicine or note. */
const leftovers = new Set();
const DATA = /^(CQ-|Dr\.|Nurse |Lakshmi|Ramesh|Sara|Arjun|Fatima|Metformin|Amlodipine|Vitamin|Atorvastatin|Aspirin|HbA1c|Fasting|LDL|Total|Hemoglobin|Creatinine|TSH|CareQ|EN$|SpO|BP |Diabetes|General|Cardiology|Diabetology|1 tablet|1 capsule|HbA1c above)/;
// names, AM/PM and the note this test types are data, not screen wording
const NAMES = /(Dr\.|Nurse) [A-Z][a-z]+( [A-Z][a-z]+)?|Lakshmi|Arjun|Button test note|Cardiology|[AP]M\b/g;
const scanEnglish = async (screen) => { for (const t of await run('return U.english();')) if (!DATA.test(t) && /[A-Za-z]{3}/.test(t.replace(NAMES, '')) && !/mg\b|mmHg|mg\/dL|bpm/.test(t)) leftovers.add(`${screen}: ${t}`); };

try {
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Browser.grantPermissions', { permissions: ['notifications'], origin: SITE });

  // ================= sign-in screen =================
  await load();
  // start from light mode whatever the computer prefers: the selected-button checks look for the light accent colour
  await run("localStorage.clear(); localStorage.setItem('careq:theme', 'light'); return true;"); await load();
  await check('Sign-in: dark mode switch', "const a = document.documentElement.dataset.theme; await U.label(a === 'dark' ? 'Light mode' : 'Dark mode'); const b = document.documentElement.dataset.theme; await U.label(b === 'dark' ? 'Light mode' : 'Dark mode'); return a !== b && document.documentElement.dataset.theme === a;");
  await check('Sign-in: Doctor / Nurse tab', "await U.click('Doctor / Nurse'); return U.has('Staff ID');");
  await check('Sign-in: Patient tab', "await U.click('Patient'); return U.has('Card number');");
  await check('Sign-in: Forgot your PIN', "await U.click('Forgot your PIN?'); const a = U.has('front desk'); await U.click('Forgot your PIN?'); return a && !U.has('front desk');");
  await check('Sign-in: wrong PIN shows a message', "await U.fill('Card number','CQ-1002'); await U.fill('Card PIN','000000'); await U.click('Sign in'); await U.wait(800); return U.has('Invalid ID or secret');");

  // ================= patient =================
  await signIn('Patient', 'CQ-1001', '482913');
  await check('Patient: sign in', "return U.has('Hello, Lakshmi');");
  await check('Sidebar: dark mode on and off', "const bg = () => getComputedStyle(document.body).backgroundColor; const a = bg(); document.querySelector('[aria-label$=\"mode\"]').click(); await U.wait(800); const b = bg(); document.querySelector('[aria-label$=\"mode\"]').click(); await U.wait(800); return a !== b && bg() === a;");
  await check('Text size button enlarges text', "const a = U.fontOf('Waiting list') || U.fontOf('Queue'); await U.label('Text size'); const b = U.fontOf('Waiting list') || U.fontOf('Queue'); await U.label('Text size'); await U.label('Text size'); return b > a;");
  await check('Voice alerts button on', "await U.label('Voice alerts'); return U.has('Voice alerts on') || U.has('voice');");
  await check('Voice alerts button off', "await U.label('Voice alerts'); return U.has('Voice alerts off');");
  await check('Queue: asks for the health problem, emergency first', "return U.has('What is your health problem?') && U.has('This is an emergency') && !U.has('Suggested doctors');");
  await check('Queue: a heart problem suggests two doctors', "await U.click('Chest discomfort or fast heartbeat'); await U.wait(900); return U.has('Dr. Vikram Nair') && U.has('Dr. Anita Rao') && !U.has('Dr. Meera Iyer') && U.has('Best match');");
  await check('Queue: a sugar problem suggests the diabetologist', "await U.click('Diabetes or blood sugar'); await U.wait(900); return U.has('Dr. Meera Iyer') && !U.has('Dr. Vikram Nair');");
  await check('Queue: not sure shows every doctor and queue', "await U.click('General check-up or not sure'); await U.wait(900); return U.has('Room 101') && U.has('Room 204') && U.has('Room 112') && U.has('Waiting list');");
  await check('Queue: emergency view and back', "await U.click('This is an emergency'); const a = U.has('What is the emergency?') && U.has('108'); await U.click('Not an emergency? Go back'); return a && U.has('What is your health problem?');");
  await check('Queue: get a token with a suggested doctor', "await U.click('Fever, cold or cough'); await U.wait(900); await U.click('Get my token for this doctor'); await U.wait(900); return U.has('Your token');");
  await check('Queue: Read aloud', "return await U.click('Read aloud');");
  await check('Queue: book another and go back', "await U.click('Book another visit'); const a = U.has('What is your health problem?'); await U.click('Back to my token'); return a && U.has('Your token');");
  await check('Queue: emergency reason, doctor, confirm and join', "await U.click('Book another visit'); await U.click('This is an emergency'); await U.click('Chest pain or pressure'); await U.wait(900); await U.click('I confirm this is an emergency. The care team will review my request.'); await U.click('Join queue as emergency'); await U.wait(1200); return U.has('reviewing your emergency');");
  await check('Medicines tab', "await U.click('Medicines'); await U.wait(700); return U.has('Refill soon');");
  await check('Medicines: I took it', "await U.click('I took it'); await U.wait(500); return U.has('Taken today');");
  await check('Medicines: Remind me on this device', "await U.click('Remind me on this device'); await U.wait(800); return U.has('Reminders set for');");
  await check('Medicines: Send a test reminder', "await U.click('Send a test reminder'); await U.wait(500); return !!document.querySelector('[role=alert]') && U.has('Reminder sent');");
  await check('Banner closes when tapped', "const a = document.querySelector('[role=alert]'); if (!a) return true; a.click(); await U.wait(700); return !document.querySelector('[role=alert]');");
  await check('Lab reports tab', "await U.click('Lab reports'); await U.wait(700); return U.has('Diabetes & Lipid Panel');");
  await check('Labs: Book follow-up opens doctor choice', "await U.click('Book follow-up with doctor'); return U.has('Cardiology');");
  await check('Labs: choosing a doctor books', "await U.click('Dr. Vikram Nair · Cardiology'); await U.wait(800); return U.has('Follow-up booked') && U.has('Upcoming appointments');");
  await check('My record tab', "await U.click('My record'); await U.wait(700); return U.has('Visit summaries') && U.has('142/88');");
  await check('Queue tab', "await U.click('Queue'); await U.wait(500); return U.has('Waiting list');");
  await check('Language button: Malayalam', "await U.label('Language: EN'); return U.has('കാത്തിരിക്കുന്നവരുടെ') || U.has('എന്റെ രേഖ');");
  for (const [tab, name] of [['ക്യൂ', 'queue'], ['മരുന്നുകൾ', 'medicines'], ['ലാബ് റിപ്പോർട്ടുകൾ', 'labs'], ['എന്റെ രേഖ', 'record']]) {
    await run(`const tabs = [...document.querySelectorAll('[role=tab]')]; const i = ['queue','medicines','labs','record'].indexOf('${name}'); tabs[i]?.click(); await U.wait(1200); return '${tab}';`);
    await scanEnglish(`patient ${name}`);
  }
  await check('Language button: Hindi', "await U.label('Language: മലയാളം'); return U.has('मेरा रिकॉर्ड');");
  await check('Language button: back to English', "await U.label('Language: हिन्दी'); return U.has('My record');");
  await signOut();
  await check('Sign out button', "return U.has('Welcome back');");

  // ================= doctor =================
  await load(); await signIn('Doctor / Nurse', 'dr.rao', 'Rao#Clinic-91');
  await check('Doctor: sign in', "return U.has('Queue control');");
  await check('Doctor: Text size', "const a = U.fontOf('Doctor queues'); await U.label('Text size'); const b = U.fontOf('Doctor queues'); await U.label('Text size'); await U.label('Text size'); return b > a;");
  await check('Doctor: Voice alerts', "await U.label('Voice alerts'); const a = U.has('Voice alerts on'); await U.label('Voice alerts'); return a && U.has('Voice alerts off');");
  await check('Away form opens', "await U.click('Doctor away: rounds, meal, emergency…'); return U.has('For how long');");
  await check('Away form: reason chips', "for (const r of ['Short break','Meal','Emergency','Surgery','Meeting','Other','Rounds']) { await U.click(r); if (!U.active(r)) return false; } return true;");
  await check('Away form: duration chips', "for (const m of [10,15,20,45,60,90,30]) { await U.click(m + ' min'); if (!U.active(m + ' min')) return false; } return true;");
  await check('Away form: start chips', "for (const s of ['In 15 min','In 30 min','In 1 hour','Now']) { await U.click(s); if (!U.active(s)) return false; } return true;");
  await check('Away form: Cancel closes it', "await U.click('Cancel'); return !U.has('For how long');");
  await check('Away: schedule for later', "await U.click('Doctor away: rounds, meal, emergency…'); await U.click('In 1 hour'); await U.click('Schedule and notify patients'); await U.wait(800); return U.has('scheduled for');");
  await check('Away: cancel the scheduled break', "await U.click('Cancel'); await U.wait(800); return U.has('Scheduled break cancelled');");
  await check('Away: set now', "await U.click('Doctor away: rounds, meal, emergency…'); await U.click('Set away and notify patients'); await U.wait(800); return U.has('Doctor is away');");
  await check('Away: +10 min', "await U.click('+10 min'); await U.wait(600); return U.has('Extended by 10');");
  await check('Away: +30 min', "await U.click('+30 min'); await U.wait(600); return U.has('Extended by 30');");
  await check('Away: Doctor is back', "await U.click('Doctor is back'); await U.wait(800); return !U.has('Doctor is away');");
  await check('Call next patient', "await U.click('Call next patient'); await U.wait(800); return U.has('Called next patient');");
  await check('No-show', "const n = U.leaves('No-show').length; await U.click('No-show', -1); await U.wait(800); return n > 0 && U.has('as no-show');");
  await check('Patients tab', "await U.click('Patients'); await U.wait(1200); return U.has('Find a patient');");
  await check('Open chart', "await U.click('Open chart'); await U.wait(1500); return U.has('Doctor access');");
  await check('Record vitals: opens and closes', "await U.click('Record vitals'); const a = U.has('Systolic'); await U.click('Record vitals'); return a && !U.has('Systolic');");
  await check('Save vitals', "await U.click('Record vitals'); await U.fill('Pulse (bpm)','74'); await U.click('Save vitals'); await U.wait(900); return U.has('Vitals recorded');");
  await check('Add note + Save note', "await U.click('Add note'); await U.fill('Note (visible to the patient)','Button test note'); await U.click('Save note'); await U.wait(900); return U.has('Visit note saved');");
  await check('Prescribe: time and food chips toggle', "await U.click('Prescribe'); await U.click('Night'); const a = U.active('Night'); await U.click('Night'); await U.click('After food'); const b = U.has('Empty stomach'); await U.click('Empty stomach'); return a && !U.active('Night') && b;");
  await check('Add prescription', "await U.fill('Medicine','Test Med 5mg'); await U.click('Add prescription'); await U.wait(900); return U.has('Prescription added');");
  await check('Enter result: template chips', "await U.click('Enter result'); await U.click('Lipid panel'); const a = U.has('Total Cholesterol'); await U.click('Blood & kidney'); const b = U.has('Creatinine'); await U.click('Diabetes panel'); return a && b;");
  await check('Save and notify patient', "await U.fill('HbA1c','6.0'); await U.click('Save and notify patient'); await U.wait(900); return U.has('Lab result saved');");
  await check('Doctor: Language to Malayalam changes the screen', "await U.label('Language: EN'); await U.wait(1500); return U.has('രോഗികൾ') && !U.has('Search and update patient charts');");
  await scanEnglish('doctor patients');
  await run("const n = [...document.querySelectorAll('div,span')].find((e) => e.textContent.trim() === 'ചാർട്ട് തുറക്കുക' && !e.children.length); if (n) U.control(n).click(); await U.wait(1800); return true;");
  await scanEnglish('doctor chart');
  await check('Doctor: queue screen is translated', "document.querySelectorAll('[role=tab]')[0].click(); await U.wait(1500); return U.has('അടുത്ത രോഗിയെ വിളിക്കുക');");
  await scanEnglish('doctor queue');
  await check('Doctor: Hindi', "await U.label('Language: മലയാളം'); await U.wait(1200); return U.has('कतार नियंत्रण');");
  await check('Doctor: back to English', "await U.label('Language: हिन्दी'); await U.wait(1200); return U.has('Queue control');");
  await signOut();

  // ================= nurse =================
  // a second pending emergency (Arjun, with a doctor this nurse is assigned to) so both review buttons can be pressed
  {
    const api = async (query, variables, token) => (await fetch(process.env.API || 'http://localhost:4000/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }) })).json();
    const arjun = DEMO_PATIENTS[3];
    const { data } = await api('mutation($i:String!,$s:String!){login(type:"patient",id:$i,secret:$s){token}}', { i: arjun.cardNumber, s: arjun.pin });
    await api('mutation{takeToken(doctorId:2,emergencyReason:"injury"){number}}', {}, data.login.token);
  }
  await load(); await signIn('Doctor / Nurse', 'nurse.joy', 'Joy#Ward-4417');
  await check('Nurse: sign in', "return U.has('Nurse Joy Thomas');");
  await check('Walk-in: search and Select', "await U.fill('Find patient','Ramesh'); await U.wait(600); await U.click('Select'); return U.has('Add to queue');");
  await check('Walk-in: Change', "await U.click('Change'); return !U.has('Add to queue');");
  await check('Walk-in: doctor, emergency and priority chips', "await U.fill('Find patient','Ramesh '); await U.fill('Find patient','Ramesh'); await U.wait(600); await U.click('Select'); await U.click('Dr. Vikram Nair', -1); await U.click('Heavy bleeding'); const a = U.active('Heavy bleeding'); await U.click('Heavy bleeding'); await U.click('Priority: off'); const b = U.has('Priority: on'); await U.click('Priority: on'); return a && b;");
  await check('Walk-in: emergency chip + Add to queue', "await U.click('Heavy bleeding'); await U.click('Add to queue'); await U.wait(900); return U.has('as an emergency');");
  await check('Nurse: Confirm emergency', "await U.wait(800); await U.click('Confirm emergency'); await U.wait(800); return U.has('Confirmed emergency');");
  await check('Nurse: Not an emergency', "await U.click('Not an emergency'); await U.wait(800); return U.has('moved to the regular queue');");
  await check('Nurse: register new patient (open and cancel)', "await U.click('Patients'); await U.wait(1200); await U.click('Register new patient'); const a = U.has('Create patient card'); await U.click('Cancel'); return a && !U.has('Create patient card');");
  await check('Nurse: registration asks for a name', "await U.click('Register new patient'); await U.click('Create patient card'); return U.has('Enter the full name');");
  await check('Nurse: register new patient shows card and PIN once', "await U.fill('Full name','Meena Pillai'); await U.fill('Age','29'); await U.click('Create patient card'); await U.wait(1500); const a = U.has('Patient registered') && U.has('CQ-10') && U.has('Card PIN'); await U.click('Done'); return a && !U.has('Patient registered') && U.has('Meena Pillai');");
  await check('Nurse: reset a forgotten PIN', "await U.click('Patients'); await U.wait(1200); await U.click('Open chart'); await U.wait(1500); await U.click('Forgot PIN? Reset it'); const a = U.has('Check who is asking first'); await U.click('Cancel'); await U.click('Forgot PIN? Reset it'); await U.click('I have checked. Reset PIN'); await U.wait(900); const b = U.has('New PIN issued'); await U.click('Done'); return a && b && !U.has('New PIN issued');");
  await check('Nurse: chart is limited (no prescribing)', "await U.click('Patients'); await U.wait(1200); await U.click('Open chart'); await U.wait(1500); return U.has('Record vitals') && !U.has('Prescribe');");
  await signOut();

  // ================= a brand new patient, from registration to being seen =================
  {
    const call = async (query, variables, token) => (await (await fetch(process.env.API || 'http://localhost:4000/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }) })).json()).data;
    const staff = async (code) => (await call('mutation($i:String!,$s:String!){login(type:"staff",id:$i,secret:$s){token}}', { i: code, s: DEMO_STAFF.find((x) => x.code === code).password })).login.token;
    const nurse = await staff('nurse.joy');
    const reg = (await call('mutation{registerPatient(name:"Kiran Das",age:40){pin patient{id cardNumber}}}', {}, nurse)).registerPatient;
    await load(); await signIn('Patient', reg.patient.cardNumber, reg.pin);
    await check('New patient: signs in and is asked for the problem', "return U.has('Hello, Kiran') && U.has('What is your health problem?');");
    await check('New patient: empty medicines, labs and record open', "const ok = []; for (const [t, w] of [['Medicines','Medicines'],['Lab reports','Lab reports'],['My record','No vitals recorded yet']]) { await U.click(t); await U.wait(900); ok.push(U.has(w) && !U.has('failed to load') && !U.has('Cannot read')); } await U.click('Queue'); await U.wait(900); return ok.every(Boolean);");
    await check('New patient: books with the diabetologist', "await U.click('Diabetes or blood sugar'); await U.wait(900); await U.click('Get my token for this doctor'); await U.wait(1200); return U.has('Your token') && !U.has('Cannot read');");
    const drIyer = await staff('dr.iyer');
    await call('mutation{advanceQueue(doctorId:3){number}}', {}, drIyer);
    await check('New patient: screen says it is their turn', "await U.wait(1500); return U.has(\"It's your turn\");");
    await call('mutation{advanceQueue(doctorId:3){number}}', {}, drIyer);
    await check('New patient: screen moves on after the visit', "await U.wait(1800); return !U.has(\"It's your turn. Please\") && U.has('What is your health problem?');");
    await check('Emergency offers every doctor, suggested first', "await U.click('This is an emergency'); await U.click('Heavy bleeding'); await U.wait(1200); return U.has('Room 101') && U.has('Room 204') && U.has('Room 112');");
    await signOut();

    // a browser still signed in as someone the backend no longer knows
    const ghost = signToken({ sub: 999999, role: 'patient', name: 'Nobody' }, { expiresInSec: 60 });
    await load(); await storeToken(ghost); await load(); await sleep(1500); await run(HELPERS);
    await check('Old session: sent back to sign-in', "return U.has('Welcome back');");
  }

  // ================= phone layout =================
  await load(390); await signIn('Patient', 'CQ-1003', '390168');
  await check('Phone: dark mode button', "const t = () => document.documentElement.dataset.theme; const a = t(); document.querySelector('[aria-label$=\"mode\"]').click(); await U.wait(800); const b = t(); document.querySelector('[aria-label$=\"mode\"]').click(); await U.wait(800); return a !== b && t() === a;");
  await check('Phone: A+ button', "const a = U.fontOf('Medicines'); await U.label('Increase text size'); const b = U.fontOf('Medicines'); await U.label('Increase text size'); await U.label('Increase text size'); return b > a;");
  await check('Phone: language button', "await U.label('Change language'); const ok = U.has('മരുന്നുകൾ'); await U.label('Change language'); await U.label('Change language'); return ok && U.has('Medicines');");
  await check('Phone: voice button', "await U.label('Toggle voice alerts'); const a = U.has('Voice alerts on'); await U.label('Toggle voice alerts'); return a;");
  await check('Phone: bottom tabs', "const names = []; for (const t of ['Medicines','Lab reports','My record','Queue']) names.push(await U.click(t)); return names.every(Boolean);");
  await check('Phone: sign out', "await U.label('Sign out'); await U.wait(600); return U.has('Welcome back');");
} finally {
  ws.close(); chrome.kill(); await sleep(600);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* still locked */ }
}

console.log(`\n${results.filter(Boolean).length}/${results.length} button checks passed`);
console.log(pageErrors.length ? `Page errors:\n  ${[...new Set(pageErrors)].join('\n  ')}` : 'No page errors.');
console.log(leftovers.size ? `\nEnglish still shown in Malayalam (${leftovers.size}):\n  ${[...leftovers].join('\n  ')}` : 'No untranslated screen text found.');
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
