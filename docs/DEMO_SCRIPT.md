# Demo recording script (voice-over) — target 8–10 min

Record screen + microphone. Start with the slide deck, then the live demo.

**Part 1 — Slides (≈4 min):** walk slides 1–14. Spend most time on 3, 7, 10–12.

**Part 2 — Live demo (≈5 min)**
1. `docker compose ps` — "everything runs from one compose file: Postgres, Mongo, Redis, Redpanda, Debezium, 4 services, Prometheus, Loki, Grafana."
2. Open the app on web. Say: "one React Native codebase; the three tabs are separate micro-frontends loaded by the shell, talking to one GraphQL BFF."
3. **Queue:** pick *Dr. Anita Rao*. Open a second window as another patient. Tap *Get my token* in both.
   Toggle the **console switch** → *Call next patient*. Show toast **"N patients ahead of you"** appearing instantly.
   *Behind the scenes:* "that write hit Postgres; Debezium turned the WAL change into a Kafka event; the stream-processor invalidated the Redis cache,
   recomputed waits and published a notification; the BFF pushed it over a WebSocket."
   Show Debezium topic in `docker compose exec redpanda rpk topic consume clinic.public.tokens -n 3`.
4. **Wait estimate:** call patients through; show the estimate adapting (EMA avg consult time) and "leave home in X min".
5. **Medicines:** show morning/afternoon/night grouping, tap *I took it* (Mongo check-in), point out the red **refill soon** card (Metformin, 2 days left).
6. **Labs:** tap *Demo: simulate lab uploading a result* → **Report Ready** toast → open the report: plain-language summary, red out-of-range values, *Book follow-up*.
   *Behind the scenes:* Mongo document + `lab.results` event.
7. **Grafana** (localhost:3000): requests, cache hit/miss, CDC events/sec, consumer lag, Loki logs showing `[REDACTED-PHI]`.
8. **Alert:** `docker compose stop debezium`, take two tokens, show Prometheus *Alerts* → `TokenCdcPipelineStalled` pending → firing, then the webhook at
   the gateway log: `docker compose logs bff | grep ALERT`. Restart: `docker compose start debezium`.
9. **GitHub:** show Actions tab — CI, CodeQL, Semgrep, Trivy, Gitleaks runs.
10. Close: roadmap + legacy HL7 slide in one sentence.

Checklist before recording: fresh `docker compose down -v && docker compose up --build`, wait ~60 s for Debezium to register,
run `npm run app:web`, pre-open Grafana/Prometheus tabs. **Do not commit after Nov 13, 5:00 PM.**
