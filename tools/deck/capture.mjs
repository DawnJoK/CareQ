// Captures real screenshots of the running app (production build + stand-in backend) for the slide deck.
//   node capture.mjs        (needs: backend on :4000, site on :8081, Chrome installed)
// Drives headless Chrome over the DevTools protocol. Uses the fictional demo accounts; writes PNGs to ./shots/.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { DEMO_PATIENTS, DEMO_STAFF } from '../../services/common/src/demo-accounts.js';

const SITE = process.env.SITE || 'http://localhost:8081';
const API = process.env.API || 'http://localhost:4000/graphql';
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'shots');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- API helpers ----------
async function gql(query, variables = {}, token) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }) });
  const j = await r.json();
  if (j.errors) throw new Error(j.errors[0].message);
  return j.data;
}
const login = async (type, id, secret) => (await gql('mutation($t:String!,$i:String!,$s:String!){login(type:$t,id:$i,secret:$s){token}}', { t: type, i: id, s: secret })).login.token;
const patient = (n) => DEMO_PATIENTS[n - 1];
const staff = (code) => DEMO_STAFF.find((s) => s.code === code);
const patientToken = (n) => login('patient', patient(n).cardNumber, patient(n).pin);
const staffToken = (code) => login('staff', code, staff(code).password);

// ---------- Chrome (DevTools protocol) ----------
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'careq-shots-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', '--hide-scrollbars', '--no-first-run', '--disable-gpu', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let targets;
// Chrome's DevTools endpoint only speaks plain HTTP, and only on this machine (loopback).
// nosemgrep
for (let i = 0; i < 40; i++) { try { targets = await (await fetch('http://127.0.0.1:9333/json')).json(); if (targets.length) break; } catch { /* starting */ } await sleep(250); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.on('open', r));
let seq = 0; const pending = new Map();
ws.on('message', (m) => { const d = JSON.parse(m); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const cdp = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;

/** Click the nearest interactive element whose text is exactly `text`. */
const click = (text) => evalJs(`(() => {
  const want = ${JSON.stringify(text)};
  const nodes = [...document.querySelectorAll('div,span')].filter((n) => n.children.length === 0 && n.textContent.trim() === want);
  const n = nodes[0]; if (!n) return false;
  let el = n; while (el && !(el.getAttribute && (el.getAttribute('role') || el.tabIndex === 0)) && el.parentElement) el = el.parentElement;
  (el || n).click(); return true; })()`);

async function shot(name, { token, width = 1440, height = 900, before, theme = 'light', lang = 'en' }) {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: SITE });
  await sleep(1200);
  await evalJs(`localStorage.clear(); localStorage.setItem('careq:theme', '${theme}'); localStorage.setItem('careq:lang', '"${lang}"'); ${token ? `localStorage.setItem('careq:token', ${JSON.stringify(token)});` : ''} true`);
  await cdp('Page.navigate', { url: SITE });
  await sleep(3200); // app boot + data + entrance animations
  if (before) { await before(); await sleep(1600); }
  const { result } = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(result.data, 'base64'));
  console.log('captured', name);
}

try {
  // --- state for the scenes ---
  const joy = await staffToken('nurse.joy');
  const drIyer = await staffToken('dr.iyer');
  const lakshmi = await patientToken(1);
  const sara = await patientToken(3);

  // clinicians have looked at Lakshmi's record (shows up in "who viewed my record")
  await gql('query($p:Int!){ prescriptions(patientId:$p){ id } vitals(patientId:$p){ id } }', { p: 1 }, drIyer);
  await gql('query($p:Int!){ labReports(patientId:$p){ id } }', { p: 1 }, joy);
  await gql('query($p:Int!){ visitNotes(patientId:$p){ id } }', { p: 1 }, staff && drIyer);

  await shot('login', {});
  await shot('patient-queue', { token: sara });
  await shot('patient-malayalam', { token: sara, lang: 'ml' });
  await shot('patient-dark', { token: sara, theme: 'dark' });

  await shot('patient-medicines', { token: lakshmi, before: () => click('Medicines') });
  await shot('patient-labs', { token: lakshmi, before: () => click('Lab reports') });
  await shot('patient-record', { token: lakshmi, before: () => click('My record') });

  // booking by health problem: suggested doctors with their queues (Lakshmi holds no token yet)
  await shot('patient-booking', { token: lakshmi, height: 1150, before: () => click('Chest discomfort or fast heartbeat') });

  // emergency booking form (tall viewport so the whole form is visible)
  await shot('patient-emergency', {
    token: lakshmi, width: 1440, height: 2000,
    before: async () => { await click('This is an emergency'); await sleep(600); await click('Chest pain or pressure'); await sleep(900); await click('I confirm this is an emergency. The care team will review my request.'); },
  });

  // front desk: a newly registered patient gets a card number and a one-time PIN
  const fill = (label, value) => evalJs(`(() => { const i = document.querySelector('input[aria-label="${label}"]'); if (!i) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${value}'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await shot('staff-register', {
    token: joy,
    before: async () => { await click('Patients'); await sleep(900); await click('Register new patient'); await sleep(600); await fill('Full name', 'Meena Pillai'); await sleep(200); await fill('Age', '29'); await sleep(300); await click('Create patient card'); },
  });

  // doctor on a meal break: banner for patients
  const block = await gql('mutation{ setAvailability(doctorId:1, reason:"meal", minutes:30, note:"Lunch break"){ id } }', {}, joy);
  await shot('patient-away', { token: sara });

  // staff: queue with a pending emergency + the doctor away
  await gql('mutation{ takeToken(doctorId:1, emergencyReason:"chest_pain"){ tokenId } }', {}, lakshmi);
  await shot('staff-queue', { token: joy, height: 1250 });

  await gql('mutation($i:Int!){ endAvailability(id:$i) }', { i: block.setAvailability.id }, joy);
  await shot('staff-chart', {
    token: drIyer, height: 1500,
    before: async () => { await click('Patients'); await sleep(900); await click('Open chart'); },
  });
} finally {
  ws.close();
  chrome.kill();
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
console.log('done ->', OUT);
console.log('now run: python crop.py');
