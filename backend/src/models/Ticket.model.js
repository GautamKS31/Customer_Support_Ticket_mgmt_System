const mongoose = require('mongoose');

const TICKET_PRIORITIES = ['urgent', 'high', 'medium', 'low'];

// ITSM Numeric Priority Ranking: 1 = Urgent (highest), 4 = Low (lowest)
const PRIORITY_LEVEL_MAP = {
  urgent: 1,
  high: 2,
  medium: 3,
  low: 4,
};

const LEVEL_TO_PRIORITY_MAP = {
  1: 'urgent',
  2: 'high',
  3: 'medium',
  4: 'low',
};

const TICKET_STATUSES = [
  'open',
  'in_progress',
  'pending_approval',
  'waiting_customer',
  'resolved',
  'closed',
];

const TICKET_CHANNELS = ['web_portal', 'email'];

const PRESET_TICKET_CATEGORIES = [
  'Login & Access',
  'Billing',
  'Bug / Crash',
  'Account Settings',
  'Feature Request',
  'Other',
];

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    subject: {
      type: String,
      required: [true, 'Ticket subject is required'],
      trim: true,
      minlength: [3, 'Subject must be at least 3 characters'],
      maxlength: [160, 'Subject cannot exceed 160 characters'],
    },
    description: {
      type: String,
      required: [true, 'Ticket description is required'],
      trim: true,
      minlength: [10, 'Please provide at least 10 characters of detail'],
      maxlength: [4000, 'Description cannot exceed 4000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      minlength: [2, 'Category must be at least 2 characters'],
      maxlength: [60, 'Category cannot exceed 60 characters'],
      default: 'Login & Access',
    },
    channel: {
      type: String,
      enum: TICKET_CHANNELS,
      default: 'web_portal',
    },
    priority: {
      type: String,
      enum: TICKET_PRIORITIES,
      default: 'medium',
      index: true,
    },
    priorityLevel: {
      type: Number,
      enum: [1, 2, 3, 4],
      default: 3,
      index: true,
    },
    autoEscalated: {
      type: Boolean,
      default: false,
    },
    escalationReason: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: TICKET_STATUSES,
      default: 'open',
      index: true,
    },
    resolution: {
      type: String,
      enum: ['none', 'fixed', 'duplicate', 'wont_fix'],
      default: 'none',
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isPossibleDuplicate: {
      type: Boolean,
      default: false,
      index: true,
    },
    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ticket',
      default: null,
    },
    duplicateScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    duplicateReason: {
      type: String,
      default: '',
    },
    // Jira-style Parent / Child Ticket Splitting links
    parentTicket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ticket',
      default: null,
    },
    subTickets: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Ticket',
      },
    ],
    // Linked Major Incident / Problem Ticket (cross-customer outage without merging private threads)
    incident: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
      index: true,
    },
    aiSummary: {
      type: String,
      default: '',
    },
    aiTriage: {
      ranAt: { type: Date, default: null },
      provider: { type: String, default: '' },
      duplicateVerdict: { type: String, default: '' },
      recommendedPriority: { type: String, default: '' },
      matchedArticles: [
        {
          articleId: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeArticle' },
          articleCode: String,
          title: String,
          relevanceScore: Number,
        },
      ],
      toolTrace: [
        {
          tool: String,
          summary: String,
          timestamp: Date,
        },
      ],
    },
    slaDueAt: {
      type: Date,
      required: true,
      index: true,
    },
    // Vector embedding stored directly inside MongoDB Atlas for RAG duplicate search
    embedding: {
      type: [Number],
      default: [],
    },
    embeddingProvider: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Jira-style compound indexes for O(log n) priority queues and duplicate candidate lookups
ticketSchema.index({ status: 1, priorityLevel: 1, slaDueAt: 1 });
ticketSchema.index({ customer: 1, createdAt: -1 });
ticketSchema.index({ subject: 'text', description: 'text', category: 'text' });

const Ticket = mongoose.model('Ticket', ticketSchema);

module.exports = {
  Ticket,
  TICKET_PRIORITIES,
  PRIORITY_LEVEL_MAP,
  LEVEL_TO_PRIORITY_MAP,
  TICKET_STATUSES,
  TICKET_CHANNELS,
  PRESET_TICKET_CATEGORIES,
};
