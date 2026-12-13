# CareQ — Clinic Queue, Lab Reports & Medicine Reminders

> Agentic AI & Skills Hackathon — Project Brief #13 (Medical & Clinic Operations)
> Skip the waiting room. Know when to leave, understand your lab results, never miss a pill.

CareQ is a cross-platform (web / iOS / Android) patient-care app. Patients see their **live doctor-queue position and
wait estimate**, get **plain-language lab report summaries** the moment results land, and follow a
**morning / afternoon / night medicine schedule** with refill alerts.

## Live demo

**https://dawnjok.github.io/CareQ/** runs entirely in your browser (no server): the stand-in backend is inside the page, so data is
fictional, per browser tab, and resets on reload. Its sign-in only illustrates the flow; real authentication and the databases,
Kafka and CDC are in `services/` and are tested by the **Stack end-to-end** workflow. Demo accounts:
[`services/common/src/demo-accounts.js`](services/common/src/demo-accounts.js). Rebuild with `npm run demo:build`.

## Run the real stack in GitHub Codespaces (no local Docker needed)

On the repository page choose **Code > Codespaces > Create codespace on main**. The first start takes several minutes: it starts
Postgres, MongoDB, Redis, Redpanda, Debezium, the services and monitoring, adds a demo queue and serves the app. Open the
**Ports** tab and click **CareQ app** (port 8081); Grafana is on 3000. Demo accounts:
[`services/common/src/demo-accounts.js`](services/common/src/demo-accounts.js). Keep the ports private, and stop the codespace
when you are done so it does not use up free hours. To restart by hand: `bash scripts/codespace-start.sh`.

## Looking at the stored data

With the stack running (Codespaces or `docker compose up`), open the **Ports** tab:

| Viewer | Port | Sign in |
|---|---|---|
| PostgreSQL (Adminer) | 8085 | System `PostgreSQL`, server `postgres`, user and database `careq`, password from `POSTGRES_PASSWORD` in `docker-compose.yml` |
| MongoDB (mongo-express) | 8086 | no sign-in; database `careq_labs` |

Patients, queue tokens, prescriptions, vitals and the audit log are in PostgreSQL; lab reports and medicine check-ins are in MongoDB.
Keep these ports private: they are for demonstration only.

## Run it

Prerequisites: Docker Desktop, Node 20+.

```bash
docker compose up --build        # backend + data + streaming + observability
npm install                      # frontend workspaces
npm run app:web                  # Expo web (press "w"); or `npm run app` for the Expo Go QR code
```

For a physical phone or Android emulator, point the app at your machine:
`EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:4000` (Android emulator: `http://10.0.2.2:4000`).

| URL | What |
|---|---|
| http://localhost:4000/graphql | BFF GraphQL (GraphiQL playground) |
| http://localhost:3000 | Grafana (anonymous admin) — dashboard *CareQ – Clinic Operations*, logs via Loki |
| http://localhost:9090 | Prometheus (alerts under *Alerts*) |
| http://localhost:9093 | Alertmanager |
| http://localhost:8083/connectors | Debezium CDC connector status |

## Scoring map (10 requirements × 10 pts)

| # | Requirement | Where it lives |
|---|---|---|
| 1 | Cross-platform front end | `apps/shell` — Expo / React Native + react-native-web, one codebase |
| 2 | MFE + BFF | `packages/mfe-queue`, `mfe-prescriptions`, `mfe-labs`, `mfe-records`, `mfe-clinic-queue`, chosen by role in `apps/shell/mfe-registry.js`; shared contract in `mfe-sdk`; BFF in `services/bff` |
| 3 | BFF API protocol | GraphQL (graphql-yoga) at `/graphql`, plus a WebSocket push channel at `/ws` — `services/bff/src/schema.js` |
| 4 | Caching | Redis cache-aside for queue views/doctors (`cacheAside` in `services/common`), CDC-driven invalidation, consult-time EMA |
| 5 | Polyglot persistence | **PostgreSQL** (patients, staff, appointments, tokens, prescriptions, vitals, notes, audit log) + **MongoDB** (lab report documents, medication check-in logs) |
| 6 | Event streaming + CDC | Redpanda (Kafka API) + **Debezium** capturing Postgres `tokens` and doctor availability → `clinic.public.*` topics → `stream-processor` → `notifications` → BFF → WebSocket. Lab uploads publish `lab.results` |
| 7 | Code review & security scans | `.github/workflows`: ESLint + security plugin, CodeQL, Semgrep, Gitleaks, Trivy (deps/IaC/secrets), dependency-review, Dependabot, AI PR review |
| 8 | Observability & alerting | Structured JSON logs (PHI-redacted) → Promtail → Loki; Prometheus metrics; Grafana dashboard; Alertmanager rules incl. *lab-report delivery stalled* and *CDC pipeline stalled* |
| 9 | Deployment & scaling (theory) | `docs/CareQ-Hackathon-Deck.pptx` slides 18–19 (Kubernetes, HPA/KEDA on consumer lag, multi-region) |
| 10 | Legacy integration (theory) | `docs/CareQ-Hackathon-Deck.pptx` slide 20 (HL7 v2 / Java HMS anti-corruption layer) |

## Architecture in one picture

```
 Expo app (Web/iOS/Android)  ──GraphQL + WS──►  BFF  ──REST──►  core-api ──► PostgreSQL ──CDC (Debezium)──► Redpanda
   ├ Queue MFE                                    │                │ cache                                      │
   ├ Medicines MFE                                │                ▼                                            ▼
   └ Lab reports MFE                              │              Redis ◄──── invalidate + notify ──── stream-processor
                                                  └──REST──► lab-service ──► MongoDB          lab.results ──────┘
                                                                  └─────── publishes ───────────► Redpanda
 stream-processor ──► `notifications` topic ──► BFF ──WebSocket──► "3 patients ahead of you" / "Report Ready"
```
Full write-up and diagrams: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Slide deck outline: [docs/SLIDES.md](docs/SLIDES.md).
Demo script: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Repo layout

```
apps/shell                 Expo shell: patient switcher, tab host, toast notifications, accessibility (A+ text)
packages/mfe-*             Micro-frontends (queue, medicines, labs, records, clinic-queue) + shared SDK (API client, auth, push channel, UI kit)
services/common            Logger, metrics, Kafka/Redis helpers
services/core-api          Postgres: doctors, tokens, appointments, prescriptions; Redis cache
services/lab-service       MongoDB: lab reports + reference-range flagging, medication check-ins
services/stream-processor  Kafka consumer: CDC -> cache invalidation, ETA stats, notifications
services/bff               GraphQL + WebSocket gateway for the front end
infra/                     Postgres schema+seed, Debezium connector, Prometheus/Alertmanager/Loki/Grafana
.github/workflows          CI, security scans, AI code review
tools/k6                   Peak-hour load test
tools/smoke                Auth / role-permission checks against a running backend
tools/mock-bff             In-memory backend for UI work without Docker
```

## Honest notes / limitations

- **MFEs** are independently packaged workspaces evaluated on first use by a registry, but built into one bundle, so they are
  separately owned packages rather than separately deployed apps. Runtime federation would need Re.Pack/Module Federation; the registry is the seam for that upgrade.
- **Auth** uses built-in demo accounts (card number + PIN, staff ID + password) with signed tokens and role checks. Production plan:
  OIDC, a second factor and refresh tokens. All seed data is fictional.
- **iOS and Android** builds compile from the same code but have not been run on a device. The k6 load test has not been run.
- Reference ranges are illustrative, not clinical advice.

## Emergency booking

When a patient joins a queue they choose **Routine visit** or **Emergency**. An emergency needs one reason from a fixed list of recognised red flags (no free text), a confirmation tick, and shows a "call 108 now if life is in danger" notice - the app does not replace emergency services.

| Immediate (level 1) | Urgent (level 2) |
|---|---|
| chest pain or pressure, severe breathing difficulty, stroke signs, fainting / unconscious / seizure, heavy bleeding, severe allergic reaction | high fever in a baby under 3 months, serious injury or suspected fracture, pregnancy emergency, very high or low blood sugar with confusion |

- The token gets **priority**, ordered by level, then by arrival. Other patients see only "priority", never the reason; clinic staff see the reason and level.
- **Clinic staff are alerted instantly** (live red alert, staff only). They **Confirm** the emergency or choose **Not an emergency**, which returns the patient to the regular queue; the patient is told either way.
- **Abuse guard:** at most 2 emergency requests per patient per day; every request and every staff decision is written to the audit log.

## Speed and motion

- Smooth, GPU-friendly transitions: sections fade in, cards rise in, toasts slide, buttons respond on hover and press. They switch off automatically when the device asks for reduced motion.
- Screens show **skeleton placeholders** instead of spinners, and visited screens appear instantly from a per-session cache while fresh data loads in the background (the cache is wiped on sign-out).
- **Run the fast production build** (minified, brotli-compressed, long-cached): `npm run web:prod` then open http://localhost:8081. On localhost it paints in under 200 ms (about 300 KB over the wire). `npm run web:build` / `npm run web:serve` do the two steps separately. The Expo dev server (`npx expo start --web`) is unminified and noticeably slower; use it only while editing code.

## Doctor availability (rounds, meals, emergencies)

Doctors are not always in the room. The doctor, **or a nurse assigned to that doctor**, can mark them away for a reason (rounds, short break, meal, emergency, surgery, meeting, other):

- **Now or scheduled** (up to 12 hours ahead), with an optional note; extend by 10/30 minutes or press **Doctor is back** (ending early). Overlapping breaks are refused.
- **Who can change it:** a doctor only for themselves, a nurse only for doctors they are assigned to (`staff_doctors`), enforced by the backend. Everyone else, including patients, gets a 403.
- **Waits stay honest:** estimates add the time the doctor is away (a break now delays everyone; a later break delays only patients whose turn falls after it). "Leave home in…" updates too, and "Call next patient" is disabled while the doctor is away.
- **Patients are told why:** the queue screen shows a banner ("Dr. Rao is on a meal break, back about 12:27 PM, updated by Nurse Joy") and every waiting patient gets a live message when the break starts, changes, is scheduled or ends ("Dr. Rao is back"). Messages follow the patient's language (English / Malayalam / Hindi).
- **How it flows:** the write goes to Postgres, Debezium publishes the change (`clinic.public.doctor_unavailability`), the stream processor notifies each waiting patient. Breaks that begin or expire on their own cause no database write, so the processor also polls `core-api /availability/due` every 20 seconds.

## Sign-in, roles and security

CareQ has two portals behind one login screen. What you see after signing in depends on your role, and the **backend enforces the same rules independently** (hiding a button is never the only protection).

| | Patient | Nurse | Doctor |
|---|---|---|---|
| **Signs in with** | Card number + card PIN | Staff ID + password | Staff ID + password |
| Own queue, medicines, labs, vitals, visit notes | read | | |
| Who viewed my record (access log) | read | | |
| Take a queue token / check in medicines | own | | |
| Call next patient, mark no-show, review emergencies | | assigned doctors only | own queue only |
| Register walk-in patients | | assigned doctors only | |
| Mark a doctor away / back (rounds, meals, emergencies) | | assigned doctors only | own availability only |
| Search patients, open any chart | | yes | yes |
| Record vitals, enter lab results | | yes | yes |
| Write visit notes, prescribe | | | yes |

- **Why card number + PIN (not the card number alone):** the number is printed on the card and gets shared and photographed, so it identifies the patient but is not a secret. The 6-digit PIN is the secret.
- Secrets are hashed with scrypt; sessions are signed JWTs that expire after an hour; the same token is verified by every service and by the WebSocket channel (notifications go only to the verified patient).
- 5 wrong attempts lock an account for 15 minutes; failures look identical for unknown IDs and wrong secrets; the BFF also rate-limits login requests per IP.
- Every clinician read or write of a patient's data is written to an append-only audit log, and patients can see it under **My record > Who viewed my record**. Other patients appear in shared queues only as "Sara T.".
- **Demo accounts** (fictional) live in [`services/common/src/demo-accounts.js`](services/common/src/demo-accounts.js) and are seeded when `SEED_DEMO_ACCOUNTS` is not `false`. For any real deployment: set `SEED_DEMO_ACCOUNTS=false`, set a long random `JWT_SECRET`, serve over HTTPS, and add a second factor (SMS/TOTP).
- Check the rules against a running backend: `node tools/smoke/auth-smoke.mjs` (60+ checks including doctor-availability rules, emergency booking and live notifications; it ends by locking one demo account, so restart the backend afterwards).

## Run it without Docker (UI development)

`tools/mock-bff` is an in-memory stand-in that speaks the real GraphQL/WebSocket protocol and uses the real auth, validation and wait-time code. It is **not** the submitted architecture, just a quick way to work on the UI:

```bash
cd tools/mock-bff && npm install && node server.js     # http://localhost:4000
cd apps/shell && npx expo start --web --port 8081      # http://localhost:8081  (dev server)
npm run web:prod                                       # fast production build on http://localhost:8081
```

## Front-end libraries (Expo SDK 52)

| Library | Used for |
|---|---|
| `@expo/vector-icons` (+ `expo-font`) | Tab and header icons |
| `expo-linear-gradient` | Branded header |
| `react-native-safe-area-context` | Notch/gesture-bar safe areas on iOS and Android |
| `expo-haptics` | Tactile feedback on token, check-in and "your turn" |
| `expo-speech` | **Read aloud** and optional **voice alerts** (accessibility for elderly users); works on web too |
| `expo-notifications` | Daily **medicine reminders** (morning 08:00 / afternoon 14:00 / night 21:00) and device alerts for "your turn" / "Report Ready" |
| `expo-localization` | Detects device language; UI in **English, Malayalam, Hindi** (strings are machine-assisted, have them reviewed before real use) |
| `@react-native-async-storage/async-storage` | Remembers patient, text size, language and voice setting |

Scheduled daily reminders need the native app (Expo Go on a phone); on web the *Send a test reminder* button uses the browser Notification API.

## Tests

```bash
npm run test:services    # wait estimator, lab flagging, notification rules, websocket hub
```
