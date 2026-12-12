// Peak-hour load test:  k6 run tools/k6/queue-load.js
// Ramps to 300 virtual patients polling live queue state through the BFF (exercises Redis cache + autoscaling story).
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [{ duration: '30s', target: 50 }, { duration: '1m', target: 300 }, { duration: '30s', target: 0 }],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<400'] },
};

const Q = '{ queue(doctorId: 1) { nowServing { number } waiting { number ahead etaMinutes } } }';
export default function () {
  const r = http.post('http://localhost:4000/graphql', JSON.stringify({ query: Q }), { headers: { 'Content-Type': 'application/json' } });
  check(r, { 'status 200': (x) => x.status === 200 });
  sleep(1);
}
