const mongoose = require('mongoose');

const PIPELINE_STAGES = [
  'INTAKE',
  'SPLIT_COMPLETE',
  'CLASSIFIED',
  'RAG_HISTORY_DONE',
  'RAG_KB_DONE',
  'DRAFT_VERIFIED',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'FAILED',
];

const agentContextSchema = new mongoose.Schema(
  {
    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ticket',
      required: true,
      unique: true,
      index: true,
    },
    ticketNumber: {
      type: String,
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    currentStage: {
      type: String,
      enum: PIPELINE_STAGES,
      default: 'INTAKE',
    },
    // Agent 1 Output: Intake Summary & Multi-Issue Split Analysis
    ticketSummary: {
      oneLineSummary: { type: String, default: '' },
      extractedErrorCodes: { type: [String], default: [] },
      keySignals: { type: [String], default: [] },
    },
    splitAnalysis: {
      isMultiIssue: { type: Boolean, default: false },
      detectedIssues: [
        {
          topic: String,
          category: String,
          urgencyHint: String,
        },
      ],
      recommendation: { type: String, default: '' },
    },
    // Agent 2 Output: Classification, Sentiment & Deterministic Routing
    classification: {
      intent: { type: String, default: '' },
      sentiment: { type: String, default: 'Calm' },
      category: { type: String, default: '' },
      routingQueue: { type: String, default: 'General Support' },
      recommendedPriority: { type: String, default: 'medium' },
      recommendedLevel: { type: Number, default: 3 },
      needsAutoEscalation: { type: Boolean, default: false },
      reason: { type: String, default: '' },
    },
    // Agent 3 Output: Vector RAG Ticket History Duplicate Check
    ragHistory: {
      embeddingProvider: { type: String, default: '' },
      searchedCount: { type: Number, default: 0 },
      isDuplicate: { type: Boolean, default: false },
      duplicateOfTicketId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Ticket',
        default: null,
      },
      duplicateOfTicketNumber: { type: String, default: '' },
      duplicateOfSubject: { type: String, default: '' },
      similarityScore: { type: Number, default: 0 },
      vectorScore: { type: Number, default: 0 },
      lexicalScore: { type: Number, default: 0 },
      matchedKeywords: { type: [String], default: [] },
      reason: { type: String, default: '' },
    },
    // Agent 4 Output: Vector RAG Knowledge Base Retrieval
    ragKnowledge: {
      embeddingProvider: { type: String, default: '' },
      articles: [
        {
          articleId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'KnowledgeArticle',
          },
          articleCode: String,
          title: String,
          category: String,
          summary: String,
          resolutionSteps: [String],
          relevanceScore: Number,
          vectorScore: Number,
        },
      ],
    },
    // Agent 5 Output: Draft Reply & Deterministic Verifier Gate
    draftVerification: {
      draftMessageId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message',
        default: null,
      },
      provider: { type: String, default: '' },
      verificationPassed: { type: Boolean, default: false },
      checks: [
        {
          check: String,
          passed: Boolean,
          detail: String,
        },
      ],
    },
    // Deterministic Step-by-Step Audit Trace
    executionTrace: [
      {
        stepNumber: Number,
        agentName: String,
        stage: String,
        status: { type: String, default: 'completed' },
        durationMs: Number,
        summary: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

const AgentContext = mongoose.model('AgentContext', agentContextSchema);

module.exports = { AgentContext, PIPELINE_STAGES };
