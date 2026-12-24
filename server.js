require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const http = require('http');
const agentCoordinator = require('./services/agentCoordinator');
const websiteAnalyticsService = require('./services/websiteAnalyticsService');
const websocketService = require('./services/websocketService');

const app = express();
// Behind Render's proxy: use the client's IP for rate limits and https for absolute URLs
app.set('trust proxy', parseInt(process.env.TRUST_PROXY || '1', 10));

// A database blip (e.g. a MongoDB monitor timeout) can reject a promise nobody awaits.
// Log it and keep serving: the driver reconnects on its own, and a crash would take the
// whole site down for every user.
process.on('unhandledRejection', err => {
  console.error('Unhandled rejection (kept running):', err && err.message ? err.message : err);
});
const server = http.createServer(app);

// Security middleware
// Generated sites use stock photos from https image hosts, which the dashboard previews
app.use(helmet({
  contentSecurityPolicy: {
    directives: { imgSrc: ["'self'", 'data:', 'https:'], mediaSrc: ["'self'"] }
  }
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  skip: req => req.originalUrl.startsWith('/api/v1/'), // business APIs have their own per-key limits
  max: parseInt(process.env.RATE_LIMIT_MAX || '300', 10), // requests per IP per 15 min
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Every generated site's backend (assistant, menu, enquiries). Mounted before the app's CORS
// rule because published and self-hosted sites call it from other origins.
app.use('/api/kit', require('./routes/siteKit'));
app.use('/api/v1', require('./routes/apiV1'));   // each business's own REST API (key auth, CORS *)
// Telegram and WhatsApp webhooks (before the JSON parser: WhatsApp's signature needs the raw body)
app.use('/bots', require('./routes/bots').router);

// CORS configuration
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve static files for generated images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// MongoDB connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-business-toolkit')
.then(async () => {
  console.log('✅ MongoDB connected successfully');
  require('./services/ideaService').start(); // background idea analysis (picks up queued ideas after a restart)
  require('./routes/bots').startPolling();
  require('./services/lawWatch').start();      // daily check of official pages when LAW_WATCH=1
  require('./services/dueReminders').start();  // due-date reminders to linked chats when DUE_REMINDERS=1

  // Initialize stock images
  const stockImageService = require('./services/stockImageService');
  await stockImageService.initializeDefaultImages();
})
.catch(err => console.error('❌ MongoDB connection error:', err.message,
  /bad auth|authentication failed/i.test(err.message) ? '-> check the username/password in MONGODB_URI' :
  /ENOTFOUND|querySrv/i.test(err.message) ? '-> check the cluster host in MONGODB_URI' :
  /whitelist|IP/i.test(err.message) ? '-> add 0.0.0.0/0 in Atlas Network Access' : ''));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/websites', require('./routes/websites'));
app.use('/api/marketing', require('./routes/marketing'));
app.use('/api/leads', require('./routes/leads'));
app.use('/api/chatbot', require('./routes/chatbot'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/images', require('./routes/images'));
app.use('/api/business', require('./routes/business'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/feedback', require('./routes/feedback'));
app.use('/api/emails', require('./routes/emails'));
app.use('/api/email-lists', require('./routes/emailLists'));
app.use('/api/promotions', require('./routes/promotions'));
app.use('/api/ideas', require('./routes/ideas'));
app.use('/api/site-api', require('./routes/siteApi'));
app.use('/api/workspaces', require('./routes/workspaces'));
app.use('/api/journey', require('./routes/journey').router);
app.use('/api/chat-links', require('./routes/bots').links);
app.use('/api/founder-tools', require('./routes/founderTools'));
app.use('/api/account', require('./routes/account'));
app.use('/files', require('./routes/journey').files);   // signed 24-hour download links for the chat bot
app.use('/api/deployments', require('./routes/deployments'));
app.use('/runner-api', require('./routes/runner'));

// Agent Routes
app.use('/api/agents/website-generator', require('./agents/websiteGeneratorAgent').router);
app.use('/api/agents/image-generator', require('./agents/imageGeneratorAgent').router);
app.use('/api/agents/marketing-agent', require('./agents/marketingAgent').router);
app.use('/api/agents/analytics-agent', require('./agents/analyticsAgent').router);


// System status endpoint
app.get('/api/system/status', async (req, res) => {
  try {
    const systemStatus = await agentCoordinator.getSystemStatus();
    res.json(systemStatus);
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Failed to get system status',
      error: error.message
    });
  }
});

// Metrics: workflow and stage counters, stage timings (p50/p95), LLM call stats,
// and where website images came from.
app.get('/api/metrics', (req, res) => {
  const metrics = require('./services/metrics');
  const imageSourceService = require('./services/imageSourceService');
  res.json({ ...metrics.snapshot(), imageSources: imageSourceService.getStats(), uptimeSec: Math.round(process.uptime()),
    queues: { builds: { running: agentCoordinator.active, waiting: agentCoordinator.waiting.length }, ideas: require('./services/ideaService').stats() },
    assistant: require('./services/siteAssistant').stats() });
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const health = await agentCoordinator.healthCheck();
    res.json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      database: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown',
      agents: health
    });
  } catch (error) {
    res.status(500).json({
      status: 'ERROR',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Dashboard and landing page (React app in client/, built to client/dist; hash routing,
// so only "/" and the static assets are served from here)
const clientDist = path.join(__dirname, 'client', 'dist');
app.use(express.static(clientDist, {
  index: 'index.html',
  maxAge: '7d', // assets have content hashes in their names
  setHeaders: (res, filePath) => { if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); }
}));

// Public website routes (must be last to avoid conflicts with API routes)
app.use('/', require('./routes/public'));

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err.stack);
  res.status(500).json({ 
    message: 'Something went wrong!',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

const PORT = process.env.PORT || 5001;

// Initialize WebSocket service
websocketService.initialize(server);

server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📱 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🌐 API available at: http://localhost:${PORT}/api`);
  console.log(`🔌 WebSocket available at: ws://localhost:${PORT}/ws/chat`);
  console.log(`🔧 Nodemon hot reloading: ACTIVE - ${new Date().toLocaleTimeString()} - MARKETING ENHANCED`);

  // Start real-time analytics simulation
  setTimeout(() => {
    websiteAnalyticsService.startRealTimeSimulation();
    console.log(`📊 Real-time analytics simulation started`);
  }, 5000); // Wait 5 seconds for database connection

  // Start periodic cleanup of inactive WebSocket sessions
  setInterval(() => {
    websocketService.cleanupInactiveSessions();
  }, 10 * 60 * 1000); // Every 10 minutes
});
