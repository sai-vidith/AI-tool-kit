const contextManager = require('./contextManager');
const metrics = require('./metrics');
const WebsiteContext = require('../models/WebsiteContext');
const { agent: websiteGeneratorAgent } = require('../agents/websiteGeneratorAgent');
const { agent: imageGeneratorAgent } = require('../agents/imageGeneratorAgent');
const { agent: marketingAgent } = require('../agents/marketingAgent');
const { agent: analyticsAgent } = require('../agents/analyticsAgent');
const apiAgent = require('../agents/apiAgent');

/**
 * Orchestrator for a business's workspace (v4: a dependency graph, not a line).
 *
 * Each module of a business is one stage owned by one agent. Stages declare what they
 * need; a stage starts as soon as everything it needs is done, so stages that do not
 * depend on each other run AT THE SAME TIME:
 *
 *   website-generation ──> image-generation ──> analytics-setup (audit)
 *          └──────────────> api-setup (REST agent)
 *   marketing-optimization   (needs only the business details, runs from the start)
 *
 * Every agent still reads and writes one shared record (WebsiteContext), but only its own
 * namespace, with atomic $set writes (see contextManager.updateContext), so parallel
 * agents never overwrite each other.
 *
 * Rules:
 *  - ONE component decides what runs next: this coordinator. Agents never trigger each other.
 *  - One scheduler loop per website. Asking for a module while the loop runs just wakes it.
 *  - Each module can be run again on its own ("Regenerate marketing"); its dependents are
 *    reset with it (new website -> new images and audit), nothing else is touched.
 *  - A failed stage blocks only the stages that need it. Independent modules still finish.
 *  - Bottleneck: every stage calls the same rate-limited LLM, so a global semaphore caps
 *    stages running at once across ALL businesses (MAX_CONCURRENT_STAGES). Many businesses
 *    can be in progress; only that many stages hold an LLM slot at a time.
 *  - Each stage has a timeout and up to MAX_ATTEMPTS retries with exponential backoff.
 *  - Completed stages are skipped on restart, so an interrupted build resumes.
 */
const STAGES = [
  { stage: 'website-generation', agentId: 'website-generator', statusKey: 'websiteAgent', module: 'website', needs: [],
    run: ctx => websiteGeneratorAgent.processWebsiteGeneration(ctx.websiteId, ctx.userId) },
  { stage: 'image-generation', agentId: 'image-generator', statusKey: 'imageAgent', module: 'images', needs: ['website-generation'], goesWith: 'website',
    run: ctx => imageGeneratorAgent.processImageGeneration(ctx.websiteId) },
  { stage: 'marketing-optimization', agentId: 'marketing-agent', statusKey: 'marketingAgent', module: 'marketing', needs: [],
    run: ctx => marketingAgent.processMarketingOptimization(ctx.websiteId) },
  { stage: 'analytics-setup', agentId: 'analytics-agent', statusKey: 'analyticsAgent', module: 'audit', needs: ['website-generation', 'image-generation'], goesWith: 'website',
    run: ctx => analyticsAgent.processAnalyticsSetup(ctx.websiteId) },
  { stage: 'api-setup', agentId: 'api-agent', statusKey: 'apiAgent', module: 'api', needs: ['website-generation'],
    run: ctx => apiAgent.processApiSetup(ctx.websiteId, ctx.userId) }
];
const BY_MODULE = Object.fromEntries(STAGES.map(s => [s.module, s]));
const BY_STAGE = Object.fromEntries(STAGES.map(s => [s.stage, s]));

// Every stage that (directly or through others) needs `stage`
function dependentsOf(stage) {
  const out = new Set([stage]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of STAGES) if (!out.has(s.stage) && s.needs.some(n => out.has(n))) { out.add(s.stage); grew = true; }
  }
  return [...out];
}

const MAX_ATTEMPTS = parseInt(process.env.STAGE_MAX_ATTEMPTS || '3', 10);
const STAGE_TIMEOUT_MS = parseInt(process.env.STAGE_TIMEOUT_MS || '120000', 10);
const BACKOFF_BASE_MS = parseInt(process.env.STAGE_BACKOFF_MS || '2000', 10);
const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT_STAGES || process.env.MAX_CONCURRENT_WORKFLOWS || '3', 10);

const delay = ms => new Promise(r => setTimeout(r, ms));
function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms); })
  ]).finally(() => clearTimeout(timer));
}

// Counting semaphore with a FIFO queue
class Semaphore {
  constructor(n) { this.n = n; this.used = 0; this.q = []; }
  async acquire() {
    if (this.used < this.n) { this.used++; return; }
    await new Promise(r => this.q.push(r));
  }
  release() { const next = this.q.shift(); if (next) next(); else this.used--; }
  get waiting() { return this.q.length; }
}

class AgentCoordinator {
  constructor() {
    this.agents = new Map([
      ['website-generator', websiteGeneratorAgent],
      ['image-generator', imageGeneratorAgent],
      ['marketing-agent', marketingAgent],
      ['analytics-agent', analyticsAgent],
      ['api-agent', apiAgent]
    ]);
    this.loops = new Map();     // websiteId -> { wake() } while its scheduler loop runs
    this.inflight = new Map();  // `${websiteId}:${stage}` -> true while a stage runs or waits for a slot
    this.slots = new Semaphore(MAX_CONCURRENT);
    contextManager.on('context-created', e => {
      this.runWorkflow(e.websiteId).catch(err => console.error('[coordinator] workflow crashed:', err));
    });
    contextManager.startCleanupScheduler();
    const mongoose = require('mongoose');
    const resume = () => this.resumeInterrupted().catch(err => console.error('[coordinator] resume failed:', err.message));
    if (mongoose.connection.readyState === 1) resume(); else mongoose.connection.once('connected', resume);
    console.log('✅ All agents registered; coordinator owns the stage graph');
  }

  // Start (or wake) the scheduler loop of one website. Resolves when nothing is left to run.
  async runWorkflow(websiteId) {
    const key = String(websiteId);
    const loop = this.loops.get(key);
    if (loop) { loop.wake(); return loop.done; }
    const state = { wake: () => {} };
    state.done = this.schedule(websiteId, key, state).finally(() => this.loops.delete(key));
    this.loops.set(key, state);
    return state.done;
  }

  // Run one module again (and the modules that depend on it). Other modules keep running.
  async runModule(websiteId, module) {
    const s = BY_MODULE[module];
    if (!s) throw Object.assign(new Error(`Unknown module ${module}`), { status: 400 });
    const reset = dependentsOf(s.stage).filter(st => !this.inflight.has(`${websiteId}:${st}`));
    if (this.inflight.has(`${websiteId}:${s.stage}`)) throw Object.assign(new Error('That part is already being built'), { status: 409 });
    const set = { 'workflow.status': 'in-progress', 'workflow.completedAt': null, 'workflow.failureReason': null };
    for (const st of reset) set[`${BY_STAGE[st].statusKey}.status`] = 'pending';
    // The owner asked for it, so it is part of the plan from now on
    set[`plan.modules.${module}`] = true;
    // Photos and the audit go with the website: asking for the website turns them on too
    for (const x of STAGES) if (x.goesWith === module) set[`plan.modules.${x.module}`] = true;
    await WebsiteContext.updateOne({ websiteId }, {
      $set: set,
      $pull: { 'workflow.completedStages': { $in: reset }, 'workflow.skippedStages': { $in: reset }, 'workflow.failedStages': { $in: reset } }
    });
    this.runWorkflow(websiteId).catch(err => console.error('[coordinator] module run crashed:', err));
    return { module, reset: reset.map(st => BY_STAGE[st].module) };
  }

  queuePosition() { return this.slots.waiting; }

  async schedule(websiteId, key, state) {
    const workflowStart = Date.now();
    metrics.inc('workflows_started');
    await WebsiteContext.updateOne({ websiteId }, { $set: { 'workflow.status': 'in-progress', 'workflow.runStartedAt': new Date() } });
    const running = new Map(); // stage -> promise
    const ran = new Set();     // stages started by this loop (decides whether to redeploy)
    for (;;) {
      const ctx = await contextManager.getContextDoc(websiteId);
      const wf = ctx.workflow || {};
      const done = new Set(wf.completedStages || []);
      const skipped = new Set(wf.skippedStages || []);
      const failed = new Set(wf.failedStages || []);
      const modules = ctx.plan?.modules || {};
      for (const s of STAGES) {
        if (done.has(s.stage) || skipped.has(s.stage) || failed.has(s.stage) || running.has(s.stage)) continue;
        if (modules[s.module] === false) {
          await WebsiteContext.updateOne({ websiteId }, { $addToSet: { 'workflow.skippedStages': s.stage } });
          skipped.add(s.stage);
          continue;
        }
        const blocked = s.needs.some(n => failed.has(n) || skipped.has(n));
        if (blocked) continue;
        if (!s.needs.every(n => done.has(n))) continue; // wait for what it needs
        ran.add(s.stage);
        const p = this.runStage(websiteId, s).finally(() => running.delete(s.stage));
        running.set(s.stage, p);
      }
      await WebsiteContext.updateOne({ websiteId }, { $set: {
        'workflow.runningStages': [...running.keys()],
        'workflow.currentStage': [...running.keys()][0] || wf.currentStage || 'website-generation'
      } });
      if (!running.size) break;
      // Sleep until a stage finishes or someone asks for another module
      await new Promise(resolve => { state.wake = resolve; Promise.race(running.values()).then(resolve, resolve); });
      state.wake = () => {};
    }

    const ctx = await contextManager.getContextDoc(websiteId);
    const failed = ctx.workflow.failedStages || [];
    const total = Date.now() - workflowStart;
    if (failed.length) {
      await WebsiteContext.updateOne({ websiteId }, { $set: {
        'workflow.status': 'failed', 'workflow.currentStage': 'failed', 'workflow.failedAt': new Date(), 'workflow.runningStages': []
      } });
      metrics.inc('workflows_failed');
      await this.afterBuild(websiteId, false, ran).catch(() => {});
      contextManager.emit('workflow-failed', { websiteId, stages: failed });
      return { success: false, failedStages: failed };
    }
    await WebsiteContext.updateOne({ websiteId }, { $set: {
      'workflow.status': 'completed', 'workflow.currentStage': 'completed', 'workflow.completedAt': new Date(), 'workflow.runningStages': []
    } });
    metrics.inc('workflows_completed');
    metrics.observe('workflow_ms', total);
    contextManager.emit('workflow-completed', { websiteId, ms: total });
    console.log(`🎉 Workflow completed for ${key} in ${total} ms`);
    await this.afterBuild(websiteId, true, ran).catch(err => console.warn('[coordinator] after-build:', err.message));
    return { success: true, ms: total };
  }

  async runStage(websiteId, s) {
    const ik = `${websiteId}:${s.stage}`;
    this.inflight.set(ik, true);
    const queuedAt = Date.now();
    await this.slots.acquire();
    try {
      metrics.observe('slot_wait_ms', Date.now() - queuedAt);
      contextManager.emit('stage-started', { websiteId, stage: s.stage, agentId: s.agentId });
      let lastError = null;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const t0 = Date.now();
        try {
          const ctx = await contextManager.getContextDoc(websiteId);
          await withTimeout(s.run(ctx.toObject()), STAGE_TIMEOUT_MS, s.stage);
          const ms = Date.now() - t0;
          metrics.observe(`stage_ms.${s.stage}`, ms);
          metrics.inc(`stage_success.${s.stage}`);
          await this.recordRun(websiteId, { stage: s.stage, agentId: s.agentId, attempt, ok: true, ms });
          await WebsiteContext.updateOne({ websiteId }, {
            $addToSet: { 'workflow.completedStages': s.stage },
            $set: { [`${s.statusKey}.status`]: 'completed' }
          });
          contextManager.emit('stage-completed', { websiteId, stage: s.stage, agentId: s.agentId });
          return true;
        } catch (err) {
          lastError = err;
          metrics.inc(`stage_failure.${s.stage}`);
          await this.recordRun(websiteId, { stage: s.stage, agentId: s.agentId, attempt, ok: false, ms: Date.now() - t0, error: err.message });
          console.warn(`[coordinator] ${s.stage} attempt ${attempt}/${MAX_ATTEMPTS} failed: ${err.message}`);
          if (attempt < MAX_ATTEMPTS) await delay(BACKOFF_BASE_MS * 2 ** (attempt - 1));
        }
      }
      await WebsiteContext.updateOne({ websiteId }, {
        $addToSet: { 'workflow.failedStages': s.stage },
        $set: { [`${s.statusKey}.status`]: 'failed', 'workflow.failureReason': `${s.agentId} failed in ${s.stage} after ${MAX_ATTEMPTS} attempts: ${lastError?.message}` }
      });
      return false;
    } finally {
      this.slots.release();
      this.inflight.delete(ik);
    }
  }

  // After a build: mark the idea built and give the site its backend kit (menu seeded from
  // the generated services; the owner adds prices, hours and FAQs in the dashboard).
  async afterBuild(websiteId, ok = true, ran = new Set()) {
    const ctx = await WebsiteContext.findOne({ websiteId }, { plan: 1, userId: 1, 'workflow.completedStages': 1, 'websiteAgent.generatedContent.structure.services': 1 }).lean();
    if (!ctx) return;
    if (ctx.plan?.ideaId) await require('../models/Idea').updateOne({ _id: ctx.plan.ideaId }, { $set: { status: 'built' } });
    await require('./siteAssistant').ensureKit(websiteId, ctx.userId, ctx.websiteAgent?.generatedContent?.structure?.services || []);
    // Put the new build online on the owner's own Docker server, if one is connected
    // Only when the page itself changed in this run: a new marketing plan does not redeploy
    const pageChanged = ran.has('website-generation') || ran.has('image-generation');
    if (pageChanged && (ctx.workflow?.completedStages || []).includes('website-generation') && ctx.plan?.autoDeploy !== false) {
      const r = await require('./autoDeploy').autoDeploy(websiteId, ctx.userId).catch(e => ({ skipped: e.message }));
      console.log(`[coordinator] auto-deploy ${websiteId}: ${r.deploymentId ? 'queued' : r.skipped}`);
    }
  }

  async resumeInterrupted() {
    const stuck = await WebsiteContext.find({ 'workflow.status': { $in: ['in-progress', 'pending', 'queued'] } }, { websiteId: 1 }).lean();
    for (const c of stuck) {
      console.log(`[coordinator] resuming interrupted workflow ${c.websiteId}`);
      this.runWorkflow(c.websiteId).catch(err => console.error('[coordinator] resume crashed:', err));
    }
  }

  isRunning(websiteId) { return this.loops.has(String(websiteId)); }
  runningModules(websiteId) { return STAGES.filter(s => this.inflight.has(`${websiteId}:${s.stage}`)).map(s => s.module); }

  async recordRun(websiteId, run) {
    await WebsiteContext.updateOne({ websiteId }, { $push: { 'workflow.stageRuns': { ...run, at: new Date() } } });
  }

  async getSystemStatus() {
    const agents = {};
    for (const [id, agent] of this.agents) agents[id] = agent.getStatus();
    const byStage = await WebsiteContext.aggregate([
      { $match: { 'workflow.status': 'in-progress' } },
      { $group: { _id: '$workflow.currentStage', n: { $sum: 1 } } }
    ]).catch(() => []);
    return {
      timestamp: new Date(),
      status: 'operational',
      agents,
      activeWorkflows: { total: this.loops.size, stagesRunning: this.slots.used, stagesWaiting: this.slots.waiting, maxConcurrentStages: MAX_CONCURRENT, byStage: Object.fromEntries(byStage.map(b => [b._id, b.n])) },
      metrics: metrics.snapshot(),
      process: { uptime: process.uptime(), memoryMB: Math.round(process.memoryUsage().rss / 1e6), node: process.version }
    };
  }

  async healthCheck() {
    const health = { status: 'healthy', timestamp: new Date(), agents: {}, issues: [] };
    for (const [id, agent] of this.agents) {
      const s = agent.getStatus();
      health.agents[id] = { status: s.status, lastActivity: s.lastActivity, healthy: s.status === 'active' };
      if (s.status !== 'active') { health.status = 'degraded'; health.issues.push(`Agent ${id} is not active`); }
    }
    return health;
  }

  async shutdown() {
    contextManager.removeAllListeners();
  }
}

const agentCoordinator = new AgentCoordinator();
module.exports = agentCoordinator;
module.exports.STAGES = STAGES;
module.exports.dependentsOf = dependentsOf;
