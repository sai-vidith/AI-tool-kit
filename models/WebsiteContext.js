const mongoose = require('mongoose');

// Agent Activity Log Schema
const agentActivitySchema = new mongoose.Schema({
  agentId: {
    type: String,
    required: true,
    enum: ['coordinator', 'website-generator', 'image-generator', 'marketing-agent', 'analytics-agent', 'api-agent']
  },
  action: {
    type: String,
    required: true,
    enum: ['workflow-started', 'workflow-completed', 'created', 'updated', 'processed', 'analyzed', 'generated', 'optimized']
  },
  status: {
    type: String,
    enum: ['pending', 'in-progress', 'completed', 'failed'],
    default: 'pending'
  },
  data: mongoose.Schema.Types.Mixed,
  error: String,
  processingTime: Number, // in milliseconds
  timestamp: {
    type: Date,
    default: Date.now
  }
});

// Website Context Schema - Central coordination hub
const websiteContextSchema = new mongoose.Schema({
  // Core identification
  websiteId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Website',
    required: true,
    unique: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  
  // Context versioning and locking
  version: {
    type: Number,
    default: 1
  },
  isLocked: {
    type: Boolean,
    default: false
  },
  lockedBy: {
    agentId: String,
    timestamp: Date,
    reason: String
  },
  
  // Original prompt and business context
  originalPrompt: {
    type: String,
    required: true
  },
  // What to build (from the idea's verdict): stages whose module is off are skipped
  plan: {
    modules: mongoose.Schema.Types.Mixed,
    ideaId: mongoose.Schema.Types.ObjectId,
    kind: { type: String, enum: ['business', 'website-only'], default: 'business' },
    autoDeploy: { type: Boolean, default: true }   // put it on the owner's own server after builds
  },
  businessContext: {
    name: String,
    industry: String,
    description: String,
    targetAudience: String,
    keyServices: [String],
    tone: String,
    style: String,
    keywords: [String]
  },
  
  // Website Generator Agent Data
  websiteAgent: {
    status: {
      type: String,
      enum: ['pending', 'generating', 'completed', 'failed'],
      default: 'pending'
    },
    generatedContent: {
      html: String,
      css: String,
      javascript: String,
      structure: mongoose.Schema.Types.Mixed,
      metadata: mongoose.Schema.Types.Mixed
    },
    seoData: {
      title: String,
      description: String,
      keywords: [String],
      metaTags: mongoose.Schema.Types.Mixed
    },
    lastProcessed: Date,
    processingTime: Number,
    error: String
  },
  
  // Image Generator Agent Data
  imageAgent: {
    status: {
      type: String,
      enum: ['pending', 'analyzing', 'generating', 'completed', 'failed'],
      default: 'pending'
    },
    imageRequirements: [{
      type: {
        type: String,
        enum: ['hero', 'about', 'services', 'contact', 'gallery', 'logo', 'icon']
      },
      prompt: String,
      style: String,
      dimensions: String,
      priority: Number
    }],
    generatedImages: [{
      // `type` must be wrapped: a bare `type: String` here made Mongoose treat
      // the whole array as [String] and reject every saved image (CastError).
      type: { type: String },
      source: String,
      url: String,
      filename: String,
      prompt: String,
      metadata: mongoose.Schema.Types.Mixed,
      generatedAt: Date
    }],
    lastProcessed: Date,
    processingTime: Number,
    error: String
  },
  
  // Marketing Agent Data
  marketingAgent: {
    status: {
      type: String,
      enum: ['pending', 'analyzing', 'optimizing', 'completed', 'failed'],
      default: 'pending'
    },
    seoAnalysis: {
      score: Number,
      recommendations: [String],
      keywords: [{
        keyword: String,
        difficulty: Number,
        volume: Number,
        relevance: Number
      }],
      competitorAnalysis: mongoose.Schema.Types.Mixed
    },
    // v2: LLM-generated plan (targetAudience, channels, contentIdeas,
    // seoKeywords, weeklyPlan, source: 'llm' | 'fallback')
    marketingStrategy: mongoose.Schema.Types.Mixed,
    lastProcessed: Date,
    processingTime: Number,
    error: String
  },
  
  // Analytics Agent Data
  analyticsAgent: {
    status: {
      type: String,
      enum: ['pending', 'tracking', 'analyzing', 'completed', 'failed'],
      default: 'pending'
    },
    trackingSetup: {
      googleAnalyticsId: String,
      facebookPixelId: String,
      customEvents: [mongoose.Schema.Types.Mixed],
      conversionGoals: [mongoose.Schema.Types.Mixed]
    },
    // v2: static HTML audit (scores + raw checks), see analyticsAgent.performInitialAudit
    performanceMetrics: mongoose.Schema.Types.Mixed,
    recommendations: [{
      category: String,
      priority: String,
      description: String,
      impact: String,
      effort: String
    }],
    lastProcessed: Date,
    processingTime: Number,
    error: String
  },
  
  // REST agent (v4): the business's own API (spec + key prefix; the key itself is hashed in SiteApi)
  apiAgent: {
    status: { type: String, enum: ['pending', 'generating', 'completed', 'failed'], default: 'pending' },
    openapi: mongoose.Schema.Types.Mixed,
    endpoints: [String],
    lastProcessed: Date,
    processingTime: Number,
    error: String
  },

  // Agent coordination and workflow
  workflow: {
    currentStage: {
      type: String,
      enum: ['website-generation', 'image-generation', 'marketing-optimization', 'analytics-setup', 'api-setup', 'completed', 'failed'],
      default: 'website-generation'
    },
    status: {
      type: String,
      enum: ['pending', 'queued', 'in-progress', 'completed', 'failed'],
      default: 'pending'
    },
    completedStages: [String],
    runningStages: [String],  // v4: stages run in parallel, so more than one can be running
    failedStages: [String],   // v4: a failed stage blocks only the stages that need it
    skippedStages: [String], // not in this site's plan (e.g. no marketing plan for a website-only idea)
    queuedAt: Date,
    runStartedAt: Date, // stageRuns before this belong to an earlier build
    stageRuns: [{
      stage: String, agentId: String, attempt: Number, ok: Boolean,
      ms: Number, error: String, at: Date
    }],
    nextActions: [{
      agentId: String,
      action: String,
      priority: Number,
      scheduledFor: Date,
      retryCount: {
        type: Number,
        default: 0
      },
      maxRetries: {
        type: Number,
        default: 3
      }
    }],
    dependencies: [{
      agentId: String,
      dependsOn: [String],
      status: String
    }],
    errors: [{
      stage: String,
      agentId: String,
      error: String,
      retryCount: {
        type: Number,
        default: 0
      },
      maxRetries: {
        type: Number,
        default: 3
      },
      firstOccurred: Date,
      lastAttempt: Date,
      lastError: String
    }],
    startedAt: {
      type: Date,
      default: Date.now
    },
    completedAt: Date,
    failedAt: Date,
    failureReason: String,
    totalProcessingTime: Number
  },
  
  // Activity and audit trail
  activityLog: [agentActivitySchema],
  
  // Notifications and events
  pendingNotifications: [{
    targetAgent: String,
    type: String,
    message: String,
    data: mongoose.Schema.Types.Mixed,
    createdAt: {
      type: Date,
      default: Date.now
    },
    processed: {
      type: Boolean,
      default: false
    }
  }],
  
  // Metadata
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  lastAgentActivity: Date
}, {
  timestamps: true
});

// Indexes for performance (websiteId already has unique index)
websiteContextSchema.index({ userId: 1 });
websiteContextSchema.index({ 'workflow.currentStage': 1 });
websiteContextSchema.index({ 'pendingNotifications.targetAgent': 1, 'pendingNotifications.processed': 1 });
websiteContextSchema.index({ lastAgentActivity: -1 });
websiteContextSchema.index({ version: 1 });

// Middleware to update version and timestamp
websiteContextSchema.pre('save', function(next) {
  if (this.isModified() && !this.isNew) {
    this.version += 1;
    this.updatedAt = new Date();
    this.lastAgentActivity = new Date();
  }
  next();
});

// Methods for context management
websiteContextSchema.methods.lockContext = function(agentId, reason = 'Processing') {
  this.isLocked = true;
  this.lockedBy = {
    agentId,
    timestamp: new Date(),
    reason
  };
  return this.save();
};

websiteContextSchema.methods.unlockContext = function() {
  this.isLocked = false;
  this.lockedBy = undefined;
  return this.save();
};

websiteContextSchema.methods.addActivity = function(agentId, action, status = 'completed', data = null, error = null) {
  this.activityLog.push({
    agentId,
    action,
    status,
    data,
    error,
    timestamp: new Date()
  });
  return this.save();
};

websiteContextSchema.methods.addNotification = function(targetAgent, type, message, data = null) {
  this.pendingNotifications.push({
    targetAgent,
    type,
    message,
    data,
    createdAt: new Date(),
    processed: false
  });
  return this.save();
};

websiteContextSchema.methods.getUnprocessedNotifications = function(agentId) {
  return this.pendingNotifications.filter(
    notification => notification.targetAgent === agentId && !notification.processed
  );
};

websiteContextSchema.methods.markNotificationsProcessed = function(agentId) {
  this.pendingNotifications.forEach(notification => {
    if (notification.targetAgent === agentId) {
      notification.processed = true;
    }
  });
  return this.save();
};

module.exports = mongoose.model('WebsiteContext', websiteContextSchema);
