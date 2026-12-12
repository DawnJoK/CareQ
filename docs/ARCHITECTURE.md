# CareQ architecture

## Request/update flows

### 1. Live queue ("3 patients ahead of you")
```mermaid
sequenceDiagram
  participant Staff as Reception console (Queue MFE)
  participant BFF
  participant Core as core-api
  participant PG as PostgreSQL
  participant DBZ as Debezium
  participant K as Redpanda (Kafka)
  participant SP as stream-processor
  participant R as Redis
  participant App as Patient app
  Staff->>BFF: mutation advanceQueue(doctorId)
  BFF->>Core: POST /doctors/:id/next
  Core->>PG: UPDATE tokens (done / in_consult)
  PG-->>DBZ: WAL change (logical decoding)
  DBZ->>K: clinic.public.tokens
  K->>SP: CDC event
  SP->>R: DEL cache:queue:{doctor}; update avg consult EMA
  SP->>Core: GET /queue/:id?nocache=1 (fresh)
  SP->>K: notifications (QUEUE_UPDATE / NEAR_TURN / YOUR_TURN)
  K->>BFF: notifications
  BFF-->>App: WebSocket push → toast + refetch
```
The write path never talks to Kafka directly: **Postgres is the single source of truth and CDC is the event source**, so
events can never disagree with the database (no dual-write problem).

### 1b. Doctor goes on rounds / lunch / emergency
```mermaid
sequenceDiagram
  participant N as Nurse or doctor (Queue control)
  participant Core as core-api
  participant PG as PostgreSQL
  participant K as Kafka (Debezium CDC)
  participant SP as stream-processor
  participant P as Waiting patients
  N->>Core: setAvailability(doctor, reason, minutes, startsAt?)
  Core->>Core: check role + nurse-doctor assignment, validate, reject overlaps
  Core->>PG: INSERT doctor_unavailability
  PG-->>K: clinic.public.doctor_unavailability
  K->>SP: change event
  SP->>Core: queue (waits now include the break)
  SP-->>P: "Dr. Rao is on rounds until about 11:45 (updated by Nurse Joy). Your wait is now about 52 min."
  Note over SP,Core: Breaks that start or expire on their own are found by polling /availability/due (no DB write happens)
  N->>Core: endAvailability (doctor is back early)
  SP-->>P: "Dr. Rao is back and consultations have resumed."
```
Wait estimates: `adjustForBlocks` adds the remaining time of a break in progress to everyone, and the length of a later break to patients whose projected turn falls after it starts.

### 1c. Emergency booking
A patient picks one of ten recognised emergency reasons (each mapped to triage level 1 or 2) and confirms. core-api validates the reason, enforces the 2-per-day limit, inserts a priority token (`emergency_reason`, `triage_level`, `triage_status='pending'`) ordered by level. CDC delivers the row to the stream processor, which publishes `EMERGENCY_ALERT` (the BFF forwards it **only to clinic-staff sockets**) and `EMERGENCY_REGISTERED` to the patient. A nurse or doctor confirms or downgrades (`POST /tokens/:id/triage`); a downgrade clears priority and severity so the patient takes their normal place, and the patient gets a `TRIAGE_UPDATE`. Other patients see `priority` only; the reason is returned solely to the patient and to clinic staff.

### 2. Lab report ready
Lab console → BFF → `lab-service` stores the document in **MongoDB**, flags out-of-range values against reference ranges, builds a
plain-language summary, publishes `lab.results`. `stream-processor` turns it into a `REPORT_READY` notification → BFF → patient's
WebSocket. Out-of-range reports offer one-tap *Book follow-up*.

### 3. Medicine reminders
Prescriptions (Postgres) are projected into morning/afternoon/night slots with `daysLeft` and `refillAlert` (≤5 days).
Taken/missed check-ins are high-write, flexible documents → MongoDB.

## Data placement (polyglot)
| Data | Store | Why |
|---|---|---|
| Patients, doctors, appointments, tokens, prescriptions, billing | PostgreSQL | relational integrity, transactions, advisory locks for token numbering, CDC source |
| Lab reports (variable test panels), medication check-in logs | MongoDB | schema-flexible documents, append-heavy |
| Live queue views, doctor list, consult-time EMA | Redis | sub-ms reads under waiting-room polling; invalidated by CDC |

## Caching
Cache-aside (`cacheAside`) with short TTLs (queue 15s, doctors 60s) **plus event-driven invalidation** from CDC. TTL is only a safety net.
Metrics `cache_requests_total{result=hit|miss|bypass}` feed the dashboard.

## Security & privacy
- **Authentication:** patients use card number + card PIN, clinicians use staff ID + password. Secrets are scrypt-hashed; access tokens are HS256 JWTs (1 h). Lockout after 5 failures (Redis counter), identical error for unknown ID / wrong secret, constant-time comparison.
- **Authorization (defence in depth):** the BFF forwards the caller's token; **core-api and lab-service each verify it and enforce role rules** (patient = own record only, nurse/doctor = clinical access, only doctors prescribe or write notes). The stream processor uses a short-lived `service` token. The WebSocket takes identity from the verified token, never from client-supplied IDs.
- **Audit trail:** `audit_log` records logins, failed logins, clinician reads and writes; patients can read the entries about their own record.
- **Data minimisation:** other patients appear as "Sara T." in shared queues; PHI is redacted from logs; request bodies are size-limited and validated (vitals ranges, note length, prescription fields).
- **Pipeline:** CodeQL, Semgrep, Gitleaks, Trivy, dependency-review, Dependabot, ESLint security rules, AI PR review.
- **Before production:** HTTPS/TLS everywhere, strong `JWT_SECRET` from a secrets manager, `SEED_DEMO_ACCOUNTS=false`, second factor (SMS/TOTP), refresh-token rotation, per-field encryption of PHI, and mTLS between services.

## Observability
RED metrics per service, cache metrics, CDC/consumer metrics, `up`. Alerts (`infra/prometheus/alerts.yml`):
`LabReportDeliveryStalled`, `TokenCdcPipelineStalled`, `ConsumerLagHigh`, `EventHandlingFailures`, `ServiceDown`, `HighErrorRate`,
`SlowQueueApi`, `LowCacheHitRatio` → Alertmanager → BFF webhook (swap for Slack/PagerDuty).

**Live demo of an alert:** `docker compose stop debezium`, take a few tokens in the app, wait ~90 s → `TokenCdcPipelineStalled` fires
(visible at :9090/alerts and in the gateway log; `GET :4000/internal/alerts` needs a clinician token). `docker compose stop stream-processor` instead triggers `ServiceDown`.
