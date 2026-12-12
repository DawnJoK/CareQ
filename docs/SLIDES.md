# CareQ — slide deck outline (≈14 slides)

Build this in PowerPoint/Google Slides. Each slide lists **title → content → speaker notes**. The recording must start with this deck,
then go to the live demo (see DEMO_SCRIPT.md). Diagrams below are Mermaid — paste into https://mermaid.live and export PNG/SVG.

1. **CareQ**: title. Patients skip the waiting room, clinic teams run the day, real-life interruptions handled.
2. **The problem and the product**: crowded waiting rooms, forgetful patients, doctors who step away; two portals, one secure login.
3. **System architecture** (diagram A below).
4. **Patient portal**: live queue screenshot, wait estimate, read aloud, three languages.
5. **Medicines, labs and my record**: three screenshots; who viewed my record.
6. **Doctor and nurse portal**: queue control and patient chart screenshots.
7. **When the doctor steps away**: availability banner screenshot, who can set it, notification flow.
8. **Emergency booking, done safely**: emergency form and staff review screenshots, fixed medical reasons, 108 notice, abuse guard.
9. **Front end, Req 1 and 2**: one codebase, role-based micro-frontends, motion and speed.
10. **BFF, Req 3**: GraphQL + WebSocket, token forwarding, defence in depth.
11. **Data and caching, Req 4 and 5**: Postgres, MongoDB, Redis responsibilities.
12. **Event streaming and CDC, Req 6**: queue, availability and emergency flows.
13. **Secure sign-in and role-based access**: role matrix, scrypt, tokens, lockout, audit log.
14. **Automated review and security scans, Req 7**.
15. **Observability and alerting, Req 8**.
16. **Deployment and auto-scaling, Req 9** (diagram B).
17. **Multi-region high availability, Req 9** (diagram C).
18. **Legacy hospital integration, Req 10** (diagram D).
19. **Speed, quality and scaling targets**: measured first paint and test counts; peak-load figures are targets until k6 is run.
20. **What comes next**.

The deck is generated: `cd tools/deck && npm install && node capture.mjs && python assemble.py && npm run build`
(capture.mjs needs the backend on :4000, the site on :8081 and Chrome; it refreshes the screenshots in `tools/deck/shots/`).

---

## Diagram A — system architecture
```mermaid
flowchart LR
  subgraph Client["Expo app (Web · iOS · Android)"]
    Shell --> MQ[Queue MFE]
    Shell --> MP[Medicines MFE]
    Shell --> ML[Lab reports MFE]
  end
  Client -- "GraphQL + WebSocket" --> BFF
  BFF -- REST --> CORE[core-api]
  BFF -- REST --> LAB[lab-service]
  CORE --> PG[(PostgreSQL)]
  CORE <--> REDIS[(Redis cache)]
  LAB --> MONGO[(MongoDB)]
  PG -- WAL --> DBZ[Debezium CDC]
  DBZ --> K{{Kafka / Redpanda}}
  LAB -- lab.results --> K
  K --> SP[stream-processor]
  SP --> REDIS
  SP -- notifications --> K
  K --> BFF
  subgraph Obs["Observability"]
    PROM[Prometheus] --> AM[Alertmanager]
    LOKI[Loki] --- GRAF[Grafana]
    PROM --- GRAF
  end
```

## Diagram B — deployment & auto-scaling (Kubernetes)
```mermaid
flowchart TB
  U[Patients / Staff] --> CDN[CDN + WAF<br/>static web bundle]
  CDN --> GW[API gateway / Ingress<br/>TLS, rate limit, JWT]
  GW --> BFFpods
  subgraph K8s["Kubernetes (per region, 3 AZs)"]
    BFFpods["BFF pods<br/>HPA: CPU + req/s"]
    COREpods["core-api pods<br/>HPA: CPU + p95 latency"]
    LABpods["lab-service pods<br/>HPA"]
    SPpods["stream-processor pods<br/>KEDA: Kafka consumer lag"]
  end
  BFFpods --> COREpods & LABpods
  COREpods --> RDS[(Managed Postgres<br/>Multi-AZ + read replicas)]
  COREpods --> REDISC[(Redis cluster<br/>replicas)]
  LABpods --> DOC[(MongoDB Atlas / DocumentDB<br/>replica set)]
  SPpods --> KAFKA{{Managed Kafka<br/>RF=3}}
```
**Peak-hour strategy (clinic mornings 8–11 AM):** scheduled pre-scale at 07:30 + HPA on request rate; KEDA scales stream-processors on consumer
lag (max = partition count); read-heavy queue views served from Redis (target ≥ 90% hit); read replicas for reports; PgBouncer for connections.
**Max-load handling:** rate limiting at gateway, circuit breakers + timeouts on BFF→service calls, bulkheads (separate pools per MFE backend),
graceful degradation (serve cached queue with "updated Xs ago" banner), load-shed non-critical endpoints first (billing before queue).

## Diagram C — multi-region high availability
```mermaid
flowchart LR
  DNS[Global DNS / latency + health routing] --> R1
  DNS --> R2
  subgraph R1["Region A (primary) — e.g. Mumbai"]
    A1[K8s cluster] --> PGp[(Postgres primary)]
    A1 --> KA{{Kafka A}}
  end
  subgraph R2["Region B (warm standby) — e.g. Hyderabad"]
    A2[K8s cluster] --> PGr[(Postgres replica)]
    A2 --> KB{{Kafka B}}
  end
  PGp -- async streaming replication --> PGr
  KA -- MirrorMaker 2 --> KB
```
Active/active for stateless tiers; active/passive for Postgres (promote replica, **RPO ≤ 1 min, RTO ≤ 10 min**). Mongo replica set spans regions;
Redis is a cache (rebuilt from CDC snapshot on failover). Health-checked DNS failover; quarterly game-day. Patient data residency kept within country.

## Diagram D — legacy hospital system integration (Java / HL7 v2)
```mermaid
flowchart LR
  subgraph Cloud["CareQ cloud"]
    CORE[core-api] --> ACL
    LAB[lab-service] --> ACL
    ACL["Integration service<br/>(anti-corruption layer)"] --> OUTBOX[(Outbox + retry queue + DLQ)]
    ACL <--> KAFKA{{Kafka}}
  end
  subgraph Edge["Hospital DMZ"]
    AGENT["On-prem integration agent<br/>(Mirth Connect / HAPI / Camel)<br/>outbound-only mTLS tunnel"]
  end
  subgraph OnPrem["On-premise HMS (Java / HL7 v2)"]
    HMS[Hospital Management System]
    LIS[Lab Information System]
  end
  OUTBOX -- "HTTPS + mTLS (FHIR-lite JSON)" --> AGENT
  AGENT -- "HL7 v2 over MLLP" --> HMS
  AGENT -- "HL7 v2 over MLLP" --> LIS
  LIS -- "ORU^R01 (results)" --> AGENT
  HMS -- "ADT / SIU" --> AGENT
  AGENT -- "HTTPS + mTLS" --> ACL
```
| Data | Direction | Message |
|---|---|---|
| Appointments booked in CareQ | → HMS | `SIU^S12/S13` scheduling (translated from JSON `Appointment`) |
| Patient arrival / registration | HMS → CareQ | `ADT^A04/A08` |
| Lab results | LIS → CareQ | `ORU^R01` → parsed, stored in Mongo, `lab.results` event → "Report Ready" |
| Doctor schedule changes | HMS → CareQ | `SIU^S15/S26` |

Safety principles: **anti-corruption layer** keeps HL7 out of the domain model; **outbound-only** connections from the hospital (no inbound firewall holes);
**mTLS + message signing**; **idempotency keys** (HL7 MSH-10 control ID) so replays are safe; **outbox + retry + dead-letter queue** so HMS outages never lose
messages; **strangler pattern** — new AI/cloud features sit beside the legacy system and read through events, while the HMS stays the system of record
until trust is built; **schema mapping tests** with recorded HL7 fixtures; **kill-switch** feature flag to fall back to manual desk workflow.
