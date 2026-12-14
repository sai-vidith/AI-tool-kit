const contextManager = require('./contextManager');
const metrics = require('./metrics');
const WebsiteContext = require('../models/WebsiteContext');
const { agent: websiteGeneratorAgent } = require('../agents/websiteGeneratorAgent');
const { agent: imageGeneratorAgent } = require('../agents/imageGeneratorAgent');
const { agent: marketingAgent } = require('../agents/marketingAgent');
const { agent: analyticsAgent } = require('../agents/analyticsAgent');

/**
 * Orchestrator for the website workflow.
 *
 * The workflow is a fixed pipeline of four stages. Each stage is owned by one
 * specialised agent, and every agent reads and writes the same shared record
 * (WebsiteContext in MongoDB) — the "blackboard" all agents work from.
 *
 *   website-generation -> image-generation -> marketing-optimization -> analytics-setup
 *
 * Design rules (v2, Dec 2026):
 *  - ONE component decides what runs next: this coordinator. Agents only do
 *    their own stage and return (or throw). They no longer trigger each other.
 *    (v1 had three overlapping triggers — events, notification polling and
 *    double setTimeouts — which made stages run twice or skip.)
 *  - One workflow per website runs at a time (in-memory guard + DB status).
 *  - Each stage has a timeout and up to MAX_ATTEMPTS retries with exponential
 *    backoff. A stage that still fails marks the workflow failed, with the reason.
 *  - Already-completed stages are skipped, so a workflow can be resumed.
 *  - Every stage run is timed and recorded (workflow.stageRuns + /api/metrics).
 */
const STAGES = [
  { stage: 'website-generation', agentId: 'website-generator', statusKey: 'websiteAgent', module: 'website',
    run: ctx => websiteGeneratorAgent.processWebsiteGeneration(ctx.websiteId, ctx.userId) },
  { stage: 'image-generation', agentId: 'image-generator', statusKey: 'imageAgent', module: 'images',
    run: ctx => imageGeneratorAgent.processImageGeneration(ctx.websiteId) },
  { stage: 'marketing-optimization', agentId: 'marketing-agent', statusKey: 'marketingAgent', module: 'marketing',
    run: ctx => marketingAgent.processMarketingOptimization(ctx.websiteId) },
  { stage: 'analytics-setup', agentId: 'analytics-agent', statusKey: 'analyticsAgent', module: 'audit',
    run: ctx => analyticsAgent.processAnalyticsSetup(ctx.websiteId) }
];

const MAX_ATTEMPTS = parseInt(process.env.STAGE_MAX_ATTEMPTS || '3', 10);
const STAGE_TIMEOUT_MS = parseInt(process.env.STAGE_TIMEOUT_MS || '120000', 10);
const BACKOFF_BASE_MS = parseInt(process.env.STAGE_BACKOFF_MS || '2000', 10);
// Bottleneck: every stage calls the same rate-limited LLM. Running more builds at once only
// makes them all slower (and burns retries on HTTP 429), so builds beyond this wait in a queue.
const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT_WORKFLOWS || '2', 10);

const delay = ms => new Promise(r => setTimeout(r, ms));
function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms); })
  ]).finally(() => clearTimeout(timer));
}

class AgentCoordinator {
  constructor() {
    this.agents = new Map([
      ['website-generator', websiteGeneratorAgent],
      ['image-generator', imageGeneratorAgent],
      ['marketing-agent', marketingAgent],
      ['analytics-agent', analyticsAgent]
    ]);
    this.running = new Set();
    this.active = 0;       // workflows holding a slot
    this.waiting = [];     // resolvers of workflows waiting for a slot (FIFO)
    contextManager.on('context-created', e => {
      this.runWorkflow(e.websiteId).catch(err => console.error('[coordinator] workflow crashed:', err));
    });
    contextManager.startCleanupScheduler();
    // A restart (deploy, free-tier sleep) can cut a workflow off mid-stage. Resume those:
    // completed stages are skipped, so only the unfinished work runs again.
    const mongoose = require('mongoose');
    const resume = () => this.resumeInterrupted().catch(err => console.error('[coordinator] resume failed:', err.message));
    if (mongoose.connection.readyState === 1) resume(); else mongoose.connection.once('connected', resume);
    console.log('✅ All agents registered; coordinator owns the pipeline');
  }

  async runWorkflow(websiteId) {
    const key = String(websiteId);
    if (this.running.has(key)) {
      console.log(`[coordinator] workflow ${key} already running, ignoring duplicate start`);
      return;
    }
    this.running.add(key);
    let holdsSlot = false;
    try {
      if (this.active >= MAX_CONCURRENT) {
        await WebsiteContext.updateOne({ websiteId }, { $set: { 'workflow.status': 'queued', 'workflow.queuedAt': new Date() } });
        metrics.inc('workflows_queued');
        await new Promise(resolve => this.waiting.push(resolve));
      }
      this.active++; holdsSlot = true;
      return await this.runStages(websiteId, key);
    } finally {
      this.running.delete(key);
      if (holdsSlot) { this.active--; const next = this.waiting.shift(); if (next) next(); }
    }
  }

  queuePosition(websiteId) {
    return this.running.has(String(websiteId)) ? this.waiting.length : 0;
  }

  async runStages(websiteId, key) {
    const workflowStart = Date.now();
    metrics.inc('workflows_started');
    {
      await WebsiteContext.updateOne({ websiteId }, { $set: { 'workflow.status': 'in-progress', 'workflow.runStartedAt': new Date() } });

      for (const s of STAGES) {
        const ctx = await contextManager.getContextDoc(websiteId);
        if ((ctx.workflow.completedStages || []).includes(s.stage)) continue; // resume support
        const modules = ctx.plan?.modules;
        if (modules && modules[s.module] === false) { // not part of this site's plan
          await WebsiteContext.updateOne({ websiteId }, { $addToSet: { 'workflow.skippedStages': s.stage } });
          continue;
        }

        await WebsiteContext.updateOne({ websiteId }, { $set: { 'workflow.currentStage': s.stage } });
        contextManager.emit('stage-started', { websiteId, stage: s.stage, agentId: s.agentId });

        let ok = false;
        let lastError = null;
        for (let attempt = 1; attempt <= MAX_ATTEMPTS && !ok; attempt++) {
          const t0 = Date.now();
          try {
            await withTimeout(s.run(ctx.toObject()), STAGE_TIMEOUT_MS, s.stage);
            ok = true;
            const ms = Date.now() - t0;
            metrics.observe(`stage_ms.${s.stage}`, ms);
            metrics.inc(`stage_success.${s.stage}`);
            await this.recordRun(websiteId, { stage: s.stage, agentId: s.agentId, attempt, ok: true, ms });
          } catch (err) {
            lastError = err;
            const ms = Date.now() - t0;
            metrics.inc(`stage_failure.${s.stage}`);
            await this.recordRun(websiteId, { stage: s.stage, agentId: s.agentId, attempt, ok: false, ms, error: err.message });
            console.warn(`[coordinator] ${s.stage} attempt ${attempt}/${MAX_ATTEMPTS} failed: ${err.message}`);
            if (attempt < MAX_ATTEMPTS) await delay(BACKOFF_BASE_MS * 2 ** (attempt - 1));
          }
        }

        if (!ok) {
          await WebsiteContext.updateOne({ websiteId }, { $set: {
            'workflow.status': 'failed',
            'workflow.currentStage': 'failed',
            'workflow.failedAt': new Date(),
            'workflow.failureReason': `${s.agentId} failed in ${s.stage} after ${MAX_ATTEMPTS} attempts: ${lastError?.message}`
          } });
          metrics.inc('workflows_failed');
          await this.afterBuild(websiteId, false).catch(() => {});
          contextManager.emit('workflow-failed', { websiteId, stage: s.stage, error: lastError?.message });
          return { success: false, failedStage: s.stage };
        }

        await WebsiteContext.updateOne({ websiteId }, {
          $addToSet: { 'workflow.completedStages': s.stage },
          $set: { [`${s.statusKey}.status`]: 'completed' }
        });
        contextManager.emit('stage-completed', { websiteId, stage: s.stage, agentId: s.agentId });
      }

      await WebsiteContext.updateOne({ websiteId }, { $set: {
        'workflow.status': 'completed', 'workflow.currentStage': 'completed', 'workflow.completedAt': new Date()
      } });
      const total = Date.now() - workflowStart;
      metrics.inc('workflows_completed');
      metrics.observe('workflow_ms', total);
      contextManager.emit('workflow-completed', { websiteId, ms: total });
      console.log(`🎉 Workflow completed for ${key} in ${total} ms`);
      await this.afterBuild(websiteId, true).catch(err => console.warn('[coordinator] after-build:', err.message));
      return { success: true, ms: total };
    }
  }

  // After a build: mark the idea built and give the site its backend kit (menu seeded from
  // the generated services; the owner adds prices, hours and FAQs in the dashboard).
  async afterBuild(websiteId, ok = true) {
    const ctx = await WebsiteContext.findOne({ websiteId }, { plan: 1, userId: 1, 'websiteAgent.generatedContent.structure.services': 1 }).lean();
    if (!ctx) return;
    if (ctx.plan?.ideaId) await require('../models/Idea').updateOne({ _id: ctx.plan.ideaId }, { $set: { status: 'built' } });
    await require('./siteAssistant').ensureKit(websiteId, ctx.userId, ctx.websiteAgent?.generatedContent?.structure?.services || []);
    // Put the new build online on the owner's own Docker server, if one is connected
    if (ok && ctx.plan?.autoDeploy !== false) {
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

  isRunning(websiteId) { return this.running.has(String(websiteId)); }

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
      activeWorkflows: { total: this.running.size, running: this.active, queued: this.waiting.length, maxConcurrent: MAX_CONCURRENT, byStage: Object.fromEntries(byStage.map(b => [b._id, b.n])) },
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
