# Pre-recording checklist

Automated part: `powershell -ExecutionPolicy Bypass -File scripts\pre-record.ps1`
(tests, lint, clean stack, health waits, CDC smoke test, optional k6 load test).

## Manual part
- [ ] Docker Desktop running; script finished with "Ready to record"
- [ ] `npm run app:web` loads; two browser windows open (two patients) for the queue demo
- [ ] Tabs pre-opened: Grafana (:3000), Prometheus Alerts (:9090/alerts), GraphiQL (:4000/graphql), GitHub Actions
- [ ] Push the repo to GitHub **before recording** so Actions runs are green and screenshot-able (add `ANTHROPIC_API_KEY` secret for the AI review job, or disable that workflow)
- [ ] Take screenshots (queue, medicines, labs, Grafana, firing alert, Actions) and add them to slides 4, 8, 9
- [ ] Paste k6 results into slide 13 (replace the "targets" wording); rebuild with `cd tools/deck && npm run build`
- [ ] Rehearse the alert demo once: stop Debezium, take 2 tokens, wait for `TokenCdcPipelineStalled`, then `docker compose start debezium`
- [ ] Close notifications, hide bookmarks/secrets, mic check, 1080p capture, deck first then demo
- [ ] After recording: upload deck + video + repo link before **Nov 13, 5:00 PM**; **no commits after that**
