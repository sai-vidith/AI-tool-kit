const contextManager = require('../services/contextManager');
const SiteApi = require('../models/SiteApi');

// REST agent (v4): gives every business its own REST API, so its data is not locked
// inside the website. A billing app, a delivery partner, a CRM or the owner's own script
// can read the menu, take enquiries, ask the assistant and get webhooks.
//
// The agent writes the OpenAPI description FROM the business's data (its services become the
// example menu, its name the title). No LLM call: a spec must be exact, and the data is
// already structured, so templates are both cheaper and correct.
const BASE = () => (process.env.PUBLIC_URL || 'https://ai-business-toolkit.onrender.com').replace(/\/$/, '');

function buildSpec(name, websiteId, offerings = []) {
  const example = offerings.slice(0, 3).map(o => ({ name: o.name, price: o.price || '', description: o.description || '' }));
  const err = { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
  return {
    openapi: '3.1.0',
    info: { title: `${name} API`, version: '1.0.0',
      description: `REST API for ${name}, made by AI Business Toolkit. Send the secret key as "Authorization: Bearer sk_...". Keep it on a server, never in a web page.` },
    servers: [{ url: `${BASE()}/api/v1` }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Offering: { type: 'object', properties: { name: { type: 'string' }, price: { type: 'string' }, description: { type: 'string' }, category: { type: 'string' } } },
        Enquiry: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, contact: { type: 'string' }, message: { type: 'string' },
          via: { type: 'string', enum: ['form', 'assistant', 'api'] }, status: { type: 'string', enum: ['new', 'done'] }, createdAt: { type: 'string', format: 'date-time' } } },
        NewEnquiry: { type: 'object', required: ['contact'], properties: { name: { type: 'string', maxLength: 100 }, contact: { type: 'string', maxLength: 120 }, message: { type: 'string', maxLength: 1500 } } },
        Error: { type: 'object', properties: { message: { type: 'string' } } }
      }
    },
    paths: {
      '/business': { get: { summary: 'Business details and contact facts', responses: { 200: { description: 'OK' }, 401: err } } },
      '/menu': { get: { summary: 'Services, products or menu with prices', responses: { 200: { description: 'OK',
        content: { 'application/json': { schema: { type: 'object', properties: { offerings: { type: 'array', items: { $ref: '#/components/schemas/Offering' } } } }, example: { offerings: example } } } }, 401: err } } },
      '/enquiries': {
        get: { summary: 'List enquiries, newest first', parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['new', 'done'] } },
          { name: 'since', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', maximum: 100, default: 20 } }],
          responses: { 200: { description: 'OK' }, 401: err } },
        post: { summary: 'Create an enquiry (fires the enquiry.created webhook)', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NewEnquiry' } } } },
          responses: { 201: { description: 'Created' }, 400: err, 401: err } }
      },
      '/enquiries/{id}': { patch: { summary: 'Mark an enquiry done or new', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { status: { type: 'string', enum: ['new', 'done'] } } } } } },
        responses: { 200: { description: 'OK' }, 404: err } } },
      '/ask': { post: { summary: 'Ask the business assistant a question (same answers as the website chat)',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['message'], properties: { message: { type: 'string', maxLength: 500 } } } } } },
        responses: { 200: { description: 'Answer with its source: rules, memory, llm or fallback' }, 429: err } } }
    },
    webhooks: {
      'enquiry.created': { post: { summary: 'Sent to your webhook URL when a visitor leaves an enquiry. Check X-Toolkit-Signature = sha256=HMAC(secret, timestamp + "." + body).',
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { event: { type: 'string' }, websiteId: { type: 'string' }, at: { type: 'string' }, data: { $ref: '#/components/schemas/Enquiry' } } } } } },
        responses: { 200: { description: 'Return any 2xx to acknowledge' } } } }
    },
    'x-website-id': String(websiteId)
  };
}

class ApiAgent {
  constructor() { this.agentId = 'api-agent'; this.status = 'active'; this.lastActivity = null; }

  async processApiSetup(websiteId, userId) {
    const t0 = Date.now();
    this.lastActivity = new Date();
    await contextManager.updateContext(websiteId, this.agentId, { 'apiAgent.status': 'generating' });
    const ctx = await contextManager.getContext(websiteId);
    const kit = await require('../services/siteAssistant').ensureKit(websiteId, userId, ctx.websiteAgent?.generatedContent?.structure?.services || []);
    await SiteApi.updateOne({ websiteId }, { $setOnInsert: { websiteId, userId } }, { upsert: true });
    const spec = buildSpec(ctx.businessContext?.name || 'Business', websiteId, kit.offerings || []);
    const endpoints = Object.entries(spec.paths).flatMap(([p, ops]) => Object.keys(ops).map(m => `${m.toUpperCase()} /api/v1${p}`));
    await contextManager.updateContext(websiteId, this.agentId, {
      'apiAgent.status': 'completed', 'apiAgent.openapi': spec, 'apiAgent.endpoints': endpoints,
      'apiAgent.lastProcessed': new Date(), 'apiAgent.processingTime': Date.now() - t0, 'apiAgent.error': null
    });
    await contextManager.logActivity(websiteId, this.agentId, 'generated', 'completed', { endpoints: endpoints.length });
    return { success: true, endpoints };
  }

  getStatus() { return { agentId: this.agentId, status: this.status, lastActivity: this.lastActivity }; }
}

module.exports = new ApiAgent();
module.exports.buildSpec = buildSpec;
