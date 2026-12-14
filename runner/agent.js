#!/usr/bin/env node
// Deploy runner: runs on any machine with Docker (e.g. a spare PC at home).
// It polls the toolkit for deploy jobs, serves each website from a small locked-down
// nginx container, and makes it public with a Cloudflare quick tunnel (no port forwarding,
// no account). Every site has a time limit; when it ends, the container and tunnel are removed.
//
//   TOOLKIT_URL=https://ai-business-toolkit.onrender.com RUNNER_TOKEN=aitk_rn_... node runner/agent.js
//
// The runner never sees the database connection string: it only talks to the toolkit's API.
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const BASE = (process.env.TOOLKIT_URL || 'http://localhost:5001').replace(/\/$/, '');
const TOKEN = process.env.RUNNER_TOKEN;
const MAX_SITES = parseInt(process.env.MAX_SITES || '3', 10);
const POLL_MS = parseInt(process.env.POLL_MS || '5000', 10);
const CLOUDFLARED = process.env.CLOUDFLARED || 'cloudflared';
const IMAGE = process.env.SITE_IMAGE || 'nginx:1.27-alpine';
// In-Docker mode (runner/Dockerfile): the runner itself is a container that restarts with Docker.
// Site files go to a shared named volume, sites join a private network, the tunnel reaches them
// by container name, and no port is published on the host at all.
const NETWORK = process.env.RUNNER_NETWORK || '';
const VOLUME = process.env.RUNNER_VOLUME || '';
const WORK = process.env.RUNNER_WORK || path.join(os.tmpdir(), 'aitk-runner');
const LABEL = 'aitk.deploy';
// Each runner only manages its own containers, even when several share one Docker host
const RUNNER_ID = require('crypto').createHash('sha256').update(String(process.env.RUNNER_TOKEN || '')).digest('hex').slice(0, 12);

if (!TOKEN) { console.error('Set RUNNER_TOKEN (create one in the dashboard: Deploy > Connect a server)'); process.exit(1); }
fs.mkdirSync(WORK, { recursive: true });

const sites = new Map(); // deploymentId -> { container, tunnel (child process), dir }
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function sh(cmd, args) {
  return new Promise((resolve, reject) => execFile(cmd, args, { windowsHide: true }, (err, out, errOut) =>
    err ? reject(new Error((errOut || err.message).trim().split('\n').pop())) : resolve(out.trim())));
}

async function api(p, body) {
  const res = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Runner-Token': TOKEN }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
  return data;
}
const report = (id, body) => api(`/runner-api/jobs/${id}`, body).catch(e => log('report failed', id, e.message));

function freePort() {
  return new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

// Start a quick tunnel and resolve with its public URL
function openTunnel(target) {
  return new Promise((resolve, reject) => {
    const child = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', target], { windowsHide: true });
    const timer = setTimeout(() => { child.kill(); reject(new Error('Tunnel did not start within 45 s')); }, 45000);
    const onData = buf => {
      // The site link, not cloudflared's own API host (which appears in its error messages)
      const m = String(buf).match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
      if (m) { clearTimeout(timer); resolve({ child, url: m[0] }); }
    };
    child.stdout.on('data', onData); child.stderr.on('data', onData);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`cloudflared exited (${code})`)); });
  });
}

async function waitForHttp(url, tries = 20) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 1500));
  }
  return false;
}

async function start(job) {
  const id = job.id;
  const name = `aitk-site-${id.slice(-8)}`;
  const dir = path.join(WORK, id);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), job.html);
    const port = NETWORK ? 80 : await freePort();
    const origin = NETWORK ? `http://${name}:80` : `http://127.0.0.1:${port}`;
    // Where nginx gets the files, and how it is reached
    const where = NETWORK
      ? ['--network', NETWORK, '--mount', `type=volume,src=${VOLUME},dst=/usr/share/nginx/html,volume-subpath=${id},readonly`]
      : ['-v', `${dir}:/usr/share/nginx/html:ro`, '-p', `127.0.0.1:${port}:80`];
    await report(id, { msg: `Starting container ${name}` });
    // Locked down: read-only filesystem, no new privileges, all capabilities dropped except
    // what nginx needs to switch user, 64 MB memory, a quarter of a CPU, bound to localhost only.
    const cid = await sh('docker', ['run', '-d', '--name', name,
      '--label', `${LABEL}=${id}`, '--label', `aitk.runner=${RUNNER_ID}`, '--label', `aitk.expires=${Date.now() + job.ttlMinutes * 60000}`,
      '--read-only', '--tmpfs', '/var/cache/nginx:size=8m', '--tmpfs', '/var/run:size=1m', '--tmpfs', '/tmp:size=4m',
      '--memory', '64m', '--cpus', '0.25', '--pids-limit', '64', '--security-opt', 'no-new-privileges',
      '--cap-drop', 'ALL', '--cap-add', 'CHOWN', '--cap-add', 'SETUID', '--cap-add', 'SETGID',
      ...where, IMAGE]);
    sites.set(id, { container: name, dir });
    await report(id, { container: name, image: IMAGE, msg: `Container ${cid.slice(0, 12)} up on this machine; opening tunnel` });
    if (!(await waitForHttp(`${origin}/`))) throw new Error('nginx did not answer');
    let tunnel, lastErr;
    for (let attempt = 1; attempt <= 3 && !tunnel; attempt++) {
      try { tunnel = await openTunnel(origin); }
      catch (e) {
        lastErr = e;
        await report(id, { msg: `Tunnel attempt ${attempt} failed: ${e.message}` });
        await new Promise(r => setTimeout(r, attempt * 5000));
      }
    }
    if (!tunnel) throw lastErr;
    const { child, url } = tunnel;
    sites.get(id).tunnel = child;
    child.on('exit', () => { if (sites.has(id)) { log('tunnel closed', id); stop(id, 'Tunnel closed'); } });
    // Give Cloudflare a few seconds to publish the hostname. Probing it earlier would make
    // this machine's DNS cache remember "not found" for a while.
    await new Promise(r => setTimeout(r, 8000));
    if (!sites.has(id)) return;   // stopped while the tunnel was starting
    await report(id, { status: 'running', url, msg: `Public at ${url}` });
    log('running', name, url);
  } catch (e) {
    log('failed', id, e.message);
    await cleanup(id, name);
    await report(id, { status: 'failed', error: e.message, msg: `Failed: ${e.message}` });
  }
}

async function cleanup(id, name) {
  const s = sites.get(id);
  sites.delete(id);
  if (s?.tunnel) { try { s.tunnel.kill(); } catch { /* gone */ } }
  await sh('docker', ['rm', '-f', name || s?.container || `aitk-site-${id.slice(-8)}`]).catch(() => {});
  if (s?.dir || id) fs.rmSync(path.join(WORK, id), { recursive: true, force: true });
}

async function stop(id, why) {
  await cleanup(id);
  await report(id, { status: 'stopped', msg: why || 'Stopped; container and tunnel removed' });
  log('stopped', id, why || '');
}

// Safety net: remove any of our containers past their label expiry or unknown to this process
async function sweep(keep) {
  const out = await sh('docker', ['ps', '-a', '--filter', `label=${LABEL}`, '--filter', `label=aitk.runner=${RUNNER_ID}`, '--format', `{{.Names}}|{{.Label "${LABEL}"}}|{{.Label "aitk.expires"}}`]).catch(() => null);
  if (out === null) return;   // Docker unreachable: change nothing this round
  const lines = out.split('\n').filter(Boolean);
  // A site whose container has gone (removed by hand, Docker restarted) is reported as stopped
  const present = new Set(lines.map(l => l.split('|')[1]));
  for (const [id, site] of [...sites]) {
    if (site.tunnel && !present.has(id)) await stop(id, 'Container is gone; site stopped');
  }
  for (const line of lines) {
    const [name, id, exp] = line.split('|');
    const expired = Number(exp) && Number(exp) < Date.now();
    if (expired || (!sites.has(id) && !keep.has(id))) {
      log('sweeping', name, expired ? '(expired)' : '(orphan)');
      await sh('docker', ['rm', '-f', name]).catch(() => {});
      if (sites.has(id)) await stop(id, 'Time limit reached');
    }
  }
}

let docker = '';
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    const r = await api('/runner-api/poll', { hostname: os.hostname(), docker, running: sites.size, maxSites: MAX_SITES });
    for (const s of r.stop || []) if (sites.has(s.id) || s.container) await stop(s.id, 'Stopped (time limit or stop request)');
    const keep = new Set([...(r.keep || []), ...sites.keys()]);
    if (r.job) { log('job', r.job.id, r.job.name); await start(r.job); }
    await sweep(keep);
  } catch (e) { log('poll failed:', e.message); }
  finally { busy = false; }
}

async function shutdown() {
  log('shutting down: removing all sites');
  for (const id of [...sites.keys()]) await stop(id, 'Runner shut down');
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

(async () => {
  docker = await sh('docker', ['version', '--format', '{{.Server.Version}}']).catch(() => '');
  if (!docker) { console.error('Docker is not running'); process.exit(1); }
  await sh(CLOUDFLARED, ['--version']).catch(() => { console.error('cloudflared not found (set CLOUDFLARED=path)'); process.exit(1); });
  log(`runner on ${os.hostname()} | docker ${docker} | ${BASE} | max ${MAX_SITES} sites${NETWORK ? ` | in Docker (network ${NETWORK})` : ''}`);
  // Containers left over from a previous run have no tunnel any more: remove them
  await sweep(new Set());
  tick();
  setInterval(tick, POLL_MS);
})();
