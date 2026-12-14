# Deploy runner

Hosts generated websites on any machine with Docker (a spare PC, a VPS, a Raspberry Pi),
each for a limited time, with a public HTTPS link and no port forwarding.

```
Dashboard ──(Deploy now)──▶ API ──▶ MongoDB: deployments (the job queue)
                                        ▲
runner/agent.js (your machine) ─ polls every 5 s with its runner token
   ├─ docker run nginx:1.27-alpine  (read-only, 64 MB, 0.25 CPU, caps dropped, localhost only)
   ├─ cloudflared quick tunnel ──▶ https://<random>.trycloudflare.com
   └─ reports status, URL and log lines back to the API
```

* **Time limit**: each deployment runs 15 to 120 minutes (API caps 10 to 240). The API marks
  it for stopping when the time is up; the container also carries an expiry label, and the runner
  removes expired or orphaned containers on every poll, so nothing outlives its time even if the
  API is unreachable. "Stop now" in the dashboard does the same at once.
* **Limits**: at most `MAX_SITES` (default 3) sites at a time per runner.
* **Security**: the runner holds only its own token (stored as a SHA-256 hash on the server).
  It never sees the database connection string or any other secret. A token can only claim jobs
  of the account that created it.

## Run it

Requires Node 18+, Docker and [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/).

1. Dashboard → a website → **Deploy** → **Connect a server** → copy the command.
2. In this repo's folder on the machine:

```powershell
$env:TOOLKIT_URL="https://ai-business-toolkit.onrender.com"; $env:RUNNER_TOKEN="aitk_rn_..."; node runner/agent.js
```

Optional: `MAX_SITES`, `POLL_MS`, `CLOUDFLARED` (path to the binary), `SITE_IMAGE`.
Ctrl+C removes every site it started.
