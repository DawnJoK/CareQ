// Puts a fresh database into the same starting queue as the stand-in backend, so the smoke test can run against the real stack.
//   node tools/smoke/seed-queue.mjs      (BASE=http://host:4000 to override)
import { DEMO_STAFF } from '../../services/common/src/demo-accounts.js';

const BASE = process.env.BASE || 'http://localhost:4000';
async function gql(query, variables = {}, token) {
  const r = await fetch(`${BASE}/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }) });
  const j = await r.json();
  if (j.errors) throw new Error(j.errors[0].message);
  return j.data;
}
const nurse = DEMO_STAFF.find((s) => s.code === 'nurse.joy');
const { login } = await gql('mutation($i:String!,$s:String!){login(type:"staff",id:$i,secret:$s){token}}', { i: nurse.code, s: nurse.password });
const take = (d, p) => gql('mutation($d:Int!,$p:Int){takeToken(doctorId:$d,patientId:$p){number}}', { d, p }, login.token);
const next = (d) => gql('mutation($d:Int!){advanceQueue(doctorId:$d){number}}', { d }, login.token);

await take(1, 2); await next(1);                       // patient 2 is in the room with doctor 1
await take(1, 3); await take(1, 4); await take(1, 5);  // three waiting
await take(2, 5); await next(2);                       // patient 5 is in the room with doctor 2
console.log('queue seeded');
