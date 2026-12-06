const mongoose = require('mongoose');
const {
  Ticket,
  TICKET_PRIORITIES,
  PRIORITY_LEVEL_MAP,
  LEVEL_TO_PRIORITY_MAP,
  TICKET_CHANNELS,
  TICKET_STATUSES,
} = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { AgentContext } = require('../models/AgentContext.model');
const { logActivity, getTicketActivities } = require('./activity.service');
const kbService = require('./kb.service');
const incidentService = require('./incident.service');
const { isDbConnected } = require('../config/db');
const { generateEmbedding } = require('../utils/embedding');
const ApiError = require('../utils/ApiError');

// SLA time-boxing hours mapped to ITSM priority levels (1=Urgent .. 4=Low)
const SLA_HOURS_BY_PRIORITY = {
  urgent: 1,
  high: 4,
  medium: 24,
  low: 72,
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'have',
  'has',
  'was',
  'are',
  'not',
  'but',
  'you',
  'your',
  'our',
  'into',
  'when',
  'getting',
  'issue',
  'problem',
  'help',
  'please',
  'again',
  'same',
  'still',
  'cannot',
  'cant',
  'unable',
  'team',
  'hello',
  'thanks',
]);

// Urgency keywords so critical issues are never missed even if submitted as Low/Medium
const URGENT_SIGNALS = [
  'urgent',
  'emergency',
  'production down',
  'system down',
  'outage',
  'locked out',
  'cannot login',
  'unable to login',
  '401',
  'security breach',
  'hacked',
  'charged twice',
  'double charge',
  'data loss',
  'critical',
  'blocker',
];

const HIGH_SIGNALS = [
  'crash',
  'crashing',
  '500',
  'payment failed',
  'checkout failed',
  'submission error',
  'upload failed',
  'happened twice',
  'second time',
  'blocked',
];

const assertDbReady = () => {
  if (!isDbConnected()) {
    throw new ApiError(
      503,
      'Database is not connected. Please check MONGO_URI in backend/.env.'
    );
  }
};

const normalizePriority = (input) => {
  if (input === undefined || input === null) return 'medium';
  const str = String(input).trim().toLowerCase();
  if (TICKET_PRIORITIES.includes(str)) return str;
  const numeric = parseInt(str.replace(/^p/i, ''), 10);
  if (LEVEL_TO_PRIORITY_MAP[numeric]) return LEVEL_TO_PRIORITY_MAP[numeric];
  return 'medium';
};

const calculateSlaDueDate = (priority, fromTime = Date.now()) => {
  const hours = SLA_HOURS_BY_PRIORITY[priority] || 24;
  return new Date(fromTime + hours * 60 * 60 * 1000);
};

const enrichTicketMetrics = (ticket) => {
  if (!ticket) return ticket;
  const priorityLevel =
    PRIORITY_LEVEL_MAP[ticket.priority] || ticket.priorityLevel || 3;
  const isClosed = ticket.status === 'resolved' || ticket.status === 'closed';
  const totalSlaMs = (SLA_HOURS_BY_PRIORITY[ticket.priority] || 24) * 3600 * 1000;
  const remainingMs = ticket.slaDueAt
    ? new Date(ticket.slaDueAt).getTime() - Date.now()
    : totalSlaMs;
  const remainingMinutes = Math.round(remainingMs / 60000);

  let slaStatus = 'healthy';
  if (isClosed) {
    slaStatus = 'resolved';
  } else if (remainingMs <= 0) {
    slaStatus = 'breached';
  } else if (remainingMs <= totalSlaMs * 0.25 || remainingMinutes <= 30) {
    slaStatus = 'at_risk';
  }

  return {
    ...ticket,
    priorityLevel,
    slaStatus,
    slaRemainingMinutes: remainingMinutes,
  };
};

const evaluateUrgencySignals = (subject = '', description = '') => {
  const combined = `${subject} ${description}`.toLowerCase();
  const matchedUrgent = URGENT_SIGNALS.filter((k) => combined.includes(k));
  if (matchedUrgent.length > 0) {
    return {
      recommendedPriority: 'urgent',
      recommendedLevel: 1,
      matchedSignals: matchedUrgent.slice(0, 3),
      reason: `Detected critical urgency signal(s): ${matchedUrgent.slice(0, 3).join(', ')}`,
    };
  }

  const matchedHigh = HIGH_SIGNALS.filter((k) => combined.includes(k));
  if (matchedHigh.length > 0) {
    return {
      recommendedPriority: 'high',
      recommendedLevel: 2,
      matchedSignals: matchedHigh.slice(0, 3),
      reason: `Detected high-impact signal(s): ${matchedHigh.slice(0, 3).join(', ')}`,
    };
  }

  return null;
};

const generateTicketNumber = async () => {
  const latest = await Ticket.findOne({})
    .sort({ createdAt: -1 })
    .select('ticketNumber')
    .lean();

  let nextNum = 1001;
  if (latest?.ticketNumber) {
    const match = latest.ticketNumber.match(/TKT-(\d+)/);
    if (match) {
      nextNum = parseInt(match[1], 10) + 1;
    }
  }

  let candidate = `TKT-${nextNum}`;
  while (await Ticket.exists({ ticketNumber: candidate })) {
    nextNum += 1;
    candidate = `TKT-${nextNum}`;
  }

  return candidate;
};

const extractTokens = (text = '') =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));

const buildCharBigrams = (text = '') => {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const bigrams = new Set();
  for (let i = 0; i < cleaned.length - 1; i += 1) {
    bigrams.add(cleaned.slice(i, i + 2));
  }
  return bigrams;
};

const computeDiceBigramScore = (textA, textB) => {
  const setA = buildCharBigrams(textA);
  const setB = buildCharBigrams(textB);
  if (!setA.size || !setB.size) return 0;
  let overlap = 0;
  for (const bg of setA) {
    if (setB.has(bg)) overlap += 1;
  }
  return (2 * overlap) / (setA.size + setB.size);
};

/**
 * Jira Service Management Inspired Duplicate Similarity Engine:
 * Combines 4 weighted signals:
 *  1. IDF-Weighted Token Cosine/Overlap Similarity (55%) - rare words like "401", "otp", "login" score higher
 *  2. Character Bigram Dice-Sørensen Fuzzy Similarity on Subject (25%) - catches typos ("loggin" vs "login")
 *  3. Same Category Signal (+12%)
 *  4. Recency Decay Boost (+8% if ticket was created within last 48 hours)
 */
const rankSimilarTickets = (candidates, subject, description, category) => {
  if (!candidates.length) return [];

  const incomingText = `${subject} ${description}`.trim();
  const incomingTokens = [...new Set(extractTokens(incomingText))];
  if (!incomingTokens.length && subject.trim().length < 3) return [];

  // Build document frequency (DF) across candidate window for IDF weighting
  const docTokensList = candidates.map((c) => ({
    ticket: c,
    tokens: new Set(extractTokens(`${c.subject} ${c.description}`)),
  }));

  const totalDocs = candidates.length + 1;
  const df = new Map();
  for (const token of incomingTokens) {
    df.set(token, (df.get(token) || 0) + 1);
  }
  for (const item of docTokensList) {
    for (const token of item.tokens) {
      df.set(token, (df.get(token) || 0) + 1);
    }
  }

  const getIdf = (word) => Math.log(1 + totalDocs / ((df.get(word) || 0) + 1));

  const incomingWeightSum =
    incomingTokens.reduce((sum, w) => sum + getIdf(w), 0) || 1;

  const ranked = [];

  for (const { ticket: prev, tokens: prevSet } of docTokensList) {
    const sharedWords = incomingTokens.filter((w) => prevSet.has(w));
    const sharedWeight = sharedWords.reduce((sum, w) => sum + getIdf(w), 0);
    const prevWeightSum =
      [...prevSet].reduce((sum, w) => sum + getIdf(w), 0) || 1;

    // IDF-weighted harmonic overlap (F1-like)
    const tokenScore =
      sharedWeight > 0
        ? (2 * sharedWeight) / (incomingWeightSum + prevWeightSum)
        : 0;

    // Fuzzy character bigram match on subject (handles typos!)
    const fuzzySubjectScore = computeDiceBigramScore(subject, prev.subject || '');

    const sameCategory =
      category &&
      prev.category &&
      prev.category.toLowerCase() === category.toLowerCase();

    const ageHours =
      (Date.now() - new Date(prev.createdAt).getTime()) / (1000 * 60 * 60);
    const recentBoost = ageHours <= 48 ? 0.08 : ageHours <= 168 ? 0.04 : 0;

    const combined =
      tokenScore * 0.55 +
      fuzzySubjectScore * 0.25 +
      (sameCategory ? 0.12 : 0) +
      recentBoost;

    const scorePct = Math.min(99, Math.round(combined * 100));

    if (scorePct >= 34 && (sharedWords.length >= 1 || fuzzySubjectScore >= 0.45)) {
      ranked.push({
        ticket: enrichTicketMetrics(prev),
        score: scorePct,
        sharedWords: sharedWords.slice(0, 5),
        fuzzySubjectPct: Math.round(fuzzySubjectScore * 100),
      });
    }
  }

  return ranked.sort((a, b) => b.score - a.score);
};

/**
 * Jira Stage 1: Real-Time Pre-Submission Deflection
 * Called while the customer is typing their Subject / Description BEFORE creating a duplicate ticket.
 */
const findSimilarBeforeCreate = async (query = {}, user) => {
  assertDbReady();

  const subject = (query.subject || '').trim();
  const description = (query.description || '').trim();
  const category = (query.category || '').trim();

  if (subject.length < 3 && description.length < 6) {
    return {
      similarTickets: [],
      suggestedArticles: [],
      urgencyAdvice: null,
    };
  }

  const candidateFilter =
    user.role === 'customer'
      ? { customer: user.id, status: { $ne: 'closed' } }
      : { status: { $ne: 'closed' } };

  const [candidates, suggestedArticles, activeIncident] = await Promise.all([
    Ticket.find(candidateFilter)
      .sort({ createdAt: -1 })
      .limit(25)
      .select(
        'ticketNumber subject description category priority priorityLevel status slaDueAt createdAt'
      )
      .lean(),
    kbService.searchRelevantArticles(`${subject} ${description}`, category, 3),
    incidentService.findActiveIncidentMatch(subject, description),
  ]);

  const ranked = rankSimilarTickets(candidates, subject, description, category).slice(0, 3);
  const urgencyAdvice = evaluateUrgencySignals(subject, description);

  return {
    similarTickets: ranked.map((r) => ({
      _id: r.ticket._id,
      ticketNumber: r.ticket.ticketNumber,
      subject: r.ticket.subject,
      status: r.ticket.status,
      priority: r.ticket.priority,
      priorityLevel: r.ticket.priorityLevel,
      createdAt: r.ticket.createdAt,
      score: r.score,
      sharedWords: r.sharedWords,
    })),
    suggestedArticles: suggestedArticles.map((a) => ({
      _id: a._id,
      articleCode: a.articleCode,
      title: a.title,
      category: a.category,
      summary: a.summary,
      resolutionSteps: a.resolutionSteps,
      relevanceScore: a.relevanceScore,
    })),
    urgencyAdvice,
    activeIncident,
  };
};

const createTicket = async (payload, user) => {
  assertDbReady();

  const subject = (payload.subject || '').trim();
  const description = (payload.description || '').trim();
  let priority = normalizePriority(payload.priority ?? payload.priorityLevel);
  let priorityLevel = PRIORITY_LEVEL_MAP[priority];
  const channel = TICKET_CHANNELS.includes(payload.channel)
    ? payload.channel
    : 'web_portal';

  const rawCategory = (payload.category || '').trim();
  const category =
    rawCategory.length >= 2 ? rawCategory.slice(0, 60) : 'Login & Access';

  if (subject.length < 3) {
    throw new ApiError(400, 'Subject must be at least 3 characters long.');
  }

  if (description.length < 10) {
    throw new ApiError(
      400,
      'Description must be at least 10 characters so support can investigate.'
    );
  }

  if (!mongoose.Types.ObjectId.isValid(user.id)) {
    throw new ApiError(
      400,
      'Your session user is not synced with MongoDB. Please sign out and sign in again.'
    );
  }

  // Auto-escalation check so urgent tickets submitted as Low/Medium are NEVER missed
  let autoEscalated = false;
  let escalationReason = '';
  const urgencySignal = evaluateUrgencySignals(subject, description);
  if (urgencySignal && urgencySignal.recommendedLevel < priorityLevel) {
    priority = urgencySignal.recommendedPriority;
    priorityLevel = urgencySignal.recommendedLevel;
    autoEscalated = true;
    escalationReason = `Auto-escalated to Priority ${priorityLevel} (${priority.toUpperCase()}): ${urgencySignal.reason}`;
  }

  const recentCustomerTickets = await Ticket.find({ customer: user.id })
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();

  const rankedMatches = rankSimilarTickets(
    recentCustomerTickets,
    subject,
    description,
    category
  );
  const duplicateMatch = rankedMatches[0] || null;

  // Hard Anti-Spam Duplicate Stop:
  // If the exact same customer (same name + same email) already has an ACTIVE ticket
  // with the same or near-identical message (>= 80% match), block creating a duplicate
  // and point them directly to their already-raised ticket!
  if (duplicateMatch) {
    const existing = duplicateMatch.ticket;
    const isExistingActive =
      existing.status !== 'resolved' && existing.status !== 'closed';
    const sameIdentity =
      (existing.customerName || '').trim().toLowerCase() ===
        (user.fullName || user.username || '').trim().toLowerCase() &&
      (existing.customerEmail || '').trim().toLowerCase() ===
        (user.email || '').trim().toLowerCase();
    const exactTextMatch =
      existing.subject.trim().toLowerCase() === subject.toLowerCase() &&
      existing.description.trim().toLowerCase() === description.toLowerCase();

    if (
      isExistingActive &&
      sameIdentity &&
      (exactTextMatch || duplicateMatch.score >= 80)
    ) {
      const dupErr = new ApiError(
        409,
        `This ticket is already raised under ${existing.ticketNumber} ("${existing.subject}"). Please add a follow-up update to ${existing.ticketNumber} instead of creating a duplicate ticket.`
      );
      dupErr.code = 'DUPLICATE_TICKET_BLOCKED';
      dupErr.data = {
        existingTicket: {
          _id: existing._id,
          ticketNumber: existing.ticketNumber,
          subject: existing.subject,
          status: existing.status,
          score: duplicateMatch.score,
        },
      };
      throw dupErr;
    }
  }

  // Repeat-reporter escalation: if same customer reports a duplicate issue and priority is Medium/Low, boost to High
  if (duplicateMatch && priorityLevel > 2) {
    priority = 'high';
    priorityLevel = 2;
    autoEscalated = true;
    escalationReason =
      escalationReason ||
      `Auto-escalated to Priority 2 (HIGH) because customer reported a recurring issue matching ${duplicateMatch.ticket.ticketNumber}.`;
  }

  const ticketNumber = await generateTicketNumber();
  const slaDueAt = calculateSlaDueDate(priority);
  const { embedding, provider: embeddingProvider } = await generateEmbedding(
    `${subject} ${category} ${description}`
  );

  const ticket = await Ticket.create({
    ticketNumber,
    subject,
    description,
    category,
    channel,
    priority,
    priorityLevel,
    autoEscalated,
    escalationReason,
    status: 'open',
    customer: user.id,
    customerName: user.fullName || user.username,
    customerEmail: user.email,
    slaDueAt,
    embedding,
    embeddingProvider,
    isPossibleDuplicate: Boolean(duplicateMatch),
    duplicateOf: duplicateMatch ? duplicateMatch.ticket._id : null,
    duplicateScore: duplicateMatch ? duplicateMatch.score : 0,
    duplicateReason: duplicateMatch
      ? `${duplicateMatch.score}% similarity with ${duplicateMatch.ticket.ticketNumber} ("${duplicateMatch.ticket.subject}") — matched keywords: ${duplicateMatch.sharedWords.join(', ') || 'fuzzy subject match'}`
      : '',
  });

  await Message.create({
    ticket: ticket._id,
    sender: user.id,
    senderName: user.fullName || user.username,
    senderRole: user.role === 'customer' ? 'customer' : user.role,
    body: description,
    isInternalNote: false,
    isAiDraft: false,
    approvalStatus: 'none',
  });

  await logActivity({
    ticketId: ticket._id,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'TICKET_CREATED',
    details: `Raised via ${channel === 'email' ? 'Email' : 'Web Portal'} with Priority ${priorityLevel} (${priority.toUpperCase()}) in "${category}".`,
  });

  if (autoEscalated) {
    await logActivity({
      ticketId: ticket._id,
      actorName: 'SLA Auto-Escalation Engine',
      actorRole: 'system',
      action: 'AUTO_ESCALATED',
      details: escalationReason,
    });
  }

  if (duplicateMatch) {
    await logActivity({
      ticketId: ticket._id,
      actorName: 'Jira Duplicate Engine',
      actorRole: 'system',
      action: 'DUPLICATE_DETECTED',
      details: ticket.duplicateReason,
    });
  }

  const populated = await Ticket.findById(ticket._id)
    .select('-embedding')
    .populate(
      'duplicateOf',
      'ticketNumber subject status priority priorityLevel createdAt'
    )
    .populate('assignedTo', 'fullName username email role')
    .lean();

  return enrichTicketMetrics(populated);
};

const getTickets = async (query = {}, user) => {
  assertDbReady();

  const filter = {};

  if (user.role === 'customer') {
    filter.customer = user.id;
  }

  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.priority && query.priority !== 'all') {
    filter.priority = normalizePriority(query.priority);
  }

  if (query.category && query.category !== 'all') {
    filter.category = new RegExp(`^${query.category.trim()}$`, 'i');
  }

  if (query.channel && query.channel !== 'all') {
    filter.channel = query.channel;
  }

  if (query.duplicates === 'true') {
    filter.isPossibleDuplicate = true;
  }

  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    const numericPriorityMatch = term.match(/^p?([1-4])$/i);

    if (numericPriorityMatch) {
      const level = parseInt(numericPriorityMatch[1], 10);
      const priorityName = LEVEL_TO_PRIORITY_MAP[level];
      filter.$or = [{ priorityLevel: level }, { priority: priorityName }];
    } else {
      const regex = new RegExp(term, 'i');
      filter.$or = [
        { ticketNumber: regex },
        { subject: regex },
        { description: regex },
        { category: regex },
        { priority: regex },
        { customerName: regex },
        { customerEmail: regex },
      ];
    }
  }

  const sortOrder =
    query.sort === 'newest'
      ? { createdAt: -1 }
      : { priorityLevel: 1, slaDueAt: 1, createdAt: -1 };

  const rawTickets = await Ticket.find(filter)
    .select('-embedding')
    .populate(
      'duplicateOf',
      'ticketNumber subject status priority priorityLevel createdAt'
    )
    .populate('assignedTo', 'fullName username email role')
    .sort(sortOrder)
    .lean();

  let tickets = rawTickets.map(enrichTicketMetrics);

  // In Priority Queue mode, always keep ACTIVE tickets above Resolved/Closed tickets
  if (query.sort !== 'newest') {
    tickets.sort((a, b) => {
      const aClosed = a.status === 'resolved' || a.status === 'closed' ? 1 : 0;
      const bClosed = b.status === 'resolved' || b.status === 'closed' ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      if (a.priorityLevel !== b.priorityLevel) return a.priorityLevel - b.priorityLevel;
      return new Date(a.slaDueAt) - new Date(b.slaDueAt);
    });
  }

  if (query.sla === 'at_risk') {
    tickets = tickets.filter(
      (t) => t.slaStatus === 'breached' || t.slaStatus === 'at_risk'
    );
  }

  const baseScope = user.role === 'customer' ? { customer: user.id } : {};
  const allScopedRaw = await Ticket.find(baseScope)
    .select('status priority priorityLevel slaDueAt isPossibleDuplicate')
    .lean();
  const allScoped = allScopedRaw.map(enrichTicketMetrics);

  const summary = {
    total: allScoped.length,
    open: allScoped.filter((t) => t.status === 'open').length,
    inProgress: allScoped.filter((t) => t.status === 'in_progress').length,
    pendingApproval: allScoped.filter((t) => t.status === 'pending_approval')
      .length,
    urgent: allScoped.filter(
      (t) =>
        t.priority === 'urgent' &&
        t.status !== 'resolved' &&
        t.status !== 'closed'
    ).length,
    slaAtRisk: allScoped.filter(
      (t) => t.slaStatus === 'breached' || t.slaStatus === 'at_risk'
    ).length,
    resolved: allScoped.filter(
      (t) => t.status === 'resolved' || t.status === 'closed'
    ).length,
    duplicates: allScoped.filter((t) => t.isPossibleDuplicate).length,
  };

  return { tickets, summary };
};

const getTicketById = async (ticketId, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const rawTicket = await Ticket.findById(ticketId)
    .select('-embedding')
    .populate(
      'duplicateOf',
      'ticketNumber subject status priority priorityLevel createdAt'
    )
    .populate('parentTicket', 'ticketNumber subject status priority priorityLevel')
    .populate('subTickets', 'ticketNumber subject category status priority priorityLevel')
    .populate('assignedTo', 'fullName username email role')
    .lean();

  if (!rawTicket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  if (
    user.role === 'customer' &&
    rawTicket.customer.toString() !== user.id.toString()
  ) {
    throw new ApiError(403, 'You do not have permission to view this ticket.');
  }

  const messageFilter = { ticket: rawTicket._id };
  if (user.role === 'customer') {
    messageFilter.isInternalNote = false;
    messageFilter.approvalStatus = { $in: ['none', 'approved'] };
  }

  const [messages, activities, customerHistory, agentContext] = await Promise.all([
    Message.find(messageFilter).sort({ createdAt: 1 }).lean(),
    getTicketActivities(rawTicket._id),
    Ticket.find({
      customer: rawTicket.customer,
      _id: { $ne: rawTicket._id },
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .select('ticketNumber subject status priority priorityLevel category createdAt')
      .lean(),
    user.role !== 'customer'
      ? AgentContext.findOne({ ticket: rawTicket._id }).lean()
      : Promise.resolve(null),
  ]);

  return {
    ticket: enrichTicketMetrics(rawTicket),
    messages,
    activities,
    customerHistory: customerHistory.map(enrichTicketMetrics),
    agentContext,
  };
};

const addReplyToTicket = async (ticketId, payload, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const body = (payload.body || '').trim();
  if (!body) {
    throw new ApiError(400, 'Reply message cannot be empty.');
  }

  const ticket = await Ticket.findById(ticketId);
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  if (
    user.role === 'customer' &&
    ticket.customer.toString() !== user.id.toString()
  ) {
    throw new ApiError(403, 'You can only reply to your own tickets.');
  }

  const isInternalNote =
    user.role !== 'customer' && Boolean(payload.isInternalNote);

  const message = await Message.create({
    ticket: ticket._id,
    sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
    senderName: user.fullName || user.username,
    senderRole: user.role,
    body,
    isInternalNote,
    isAiDraft: false,
    approvalStatus: 'none',
  });

  if (
    user.role === 'customer' &&
    (ticket.status === 'waiting_customer' || ticket.status === 'resolved')
  ) {
    ticket.status = 'open';
    await ticket.save();
  } else if (user.role !== 'customer' && !isInternalNote && ticket.status === 'open') {
    ticket.status = 'in_progress';
    await ticket.save();
  }

  await logActivity({
    ticketId: ticket._id,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action:
      user.role === 'customer'
        ? 'CUSTOMER_REPLIED'
        : isInternalNote
          ? 'INTERNAL_NOTE_ADDED'
          : 'STAFF_REPLIED',
    details: body.length > 100 ? `${body.slice(0, 100)}...` : body,
  });

  return message;
};

const updateTicket = async (ticketId, payload, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const ticket = await Ticket.findById(ticketId);
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  const changes = [];

  if (payload.status && TICKET_STATUSES.includes(payload.status) && payload.status !== ticket.status) {
    const oldStatus = ticket.status;
    ticket.status = payload.status;
    if (payload.status === 'resolved') {
      ticket.resolution = ticket.resolution === 'duplicate' ? 'duplicate' : 'fixed';
    }
    changes.push(`Status: ${oldStatus} → ${payload.status}`);
  }

  if (payload.priority !== undefined || payload.priorityLevel !== undefined) {
    const nextPriority = normalizePriority(
      payload.priority ?? payload.priorityLevel
    );
    if (nextPriority !== ticket.priority) {
      const oldPriority = ticket.priority;
      ticket.priority = nextPriority;
      ticket.priorityLevel = PRIORITY_LEVEL_MAP[nextPriority];
      ticket.slaDueAt = calculateSlaDueDate(
        nextPriority,
        new Date(ticket.createdAt).getTime()
      );
      changes.push(
        `Priority: ${oldPriority.toUpperCase()} → ${ticket.priorityLevel} (${nextPriority.toUpperCase()})`
      );
    }
  }

  if (payload.assignToSelf) {
    if (mongoose.Types.ObjectId.isValid(user.id)) {
      ticket.assignedTo = user.id;
      changes.push(`Assigned to ${user.fullName || user.username}`);
    }
  }

  await ticket.save();

  if (changes.length > 0) {
    await logActivity({
      ticketId: ticket._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'TICKET_UPDATED',
      details: changes.join(' | '),
    });
  }

  const updated = await Ticket.findById(ticket._id)
    .populate(
      'duplicateOf',
      'ticketNumber subject status priority priorityLevel createdAt'
    )
    .populate('assignedTo', 'fullName username email role')
    .lean();

  return enrichTicketMetrics(updated);
};

/**
 * Jira Stage 3: Link & Merge Duplicate Ticket into Primary Ticket
 */
const mergeDuplicateTicket = async (ticketId, payload, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const duplicateTicket = await Ticket.findById(ticketId);
  if (!duplicateTicket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  const targetId = payload.targetTicketId || duplicateTicket.duplicateOf;
  if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
    throw new ApiError(400, 'Please specify a valid primary ticket to merge into.');
  }

  if (targetId.toString() === duplicateTicket._id.toString()) {
    throw new ApiError(400, 'Cannot merge a ticket into itself.');
  }

  const primaryTicket = await Ticket.findById(targetId);
  if (!primaryTicket) {
    throw new ApiError(404, 'Primary target ticket not found.');
  }

  // Strict business rule: Support staff can ONLY merge tickets from the SAME customer name AND SAME email ID
  const dupName = (duplicateTicket.customerName || '').trim().toLowerCase();
  const dupEmail = (duplicateTicket.customerEmail || '').trim().toLowerCase();
  const priName = (primaryTicket.customerName || '').trim().toLowerCase();
  const priEmail = (primaryTicket.customerEmail || '').trim().toLowerCase();

  if (dupName !== priName || dupEmail !== priEmail) {
    throw new ApiError(
      400,
      `Cannot merge tickets from different customers. Both tickets must have the exact same Name and Email (${duplicateTicket.customerName} / ${duplicateTicket.customerEmail} vs ${primaryTicket.customerName} / ${primaryTicket.customerEmail}).`
    );
  }

  // Close duplicate ticket with Jira-style "duplicate" resolution
  duplicateTicket.status = 'closed';
  duplicateTicket.resolution = 'duplicate';
  duplicateTicket.isPossibleDuplicate = true;
  duplicateTicket.duplicateOf = primaryTicket._id;
  await duplicateTicket.save();

  // Notify customer on the closed duplicate ticket
  await Message.create({
    ticket: duplicateTicket._id,
    sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
    senderName: user.fullName || user.username,
    senderRole: user.role,
    body: `This ticket has been linked and merged as a duplicate of ${primaryTicket.ticketNumber} ("${primaryTicket.subject}"). All further updates and resolution steps will continue on ${primaryTicket.ticketNumber}.`,
    isInternalNote: false,
    isAiDraft: false,
    approvalStatus: 'none',
  });

  // Append customer's extra details onto the primary ticket as an internal note so nothing is lost
  await Message.create({
    ticket: primaryTicket._id,
    sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
    senderName: user.fullName || user.username,
    senderRole: user.role,
    body: `[Merged from duplicate ${duplicateTicket.ticketNumber}] Customer reported again: "${duplicateTicket.subject}" — ${duplicateTicket.description}`,
    isInternalNote: true,
    isAiDraft: false,
    approvalStatus: 'none',
  });

  // Escalate primary ticket if duplicate had higher urgency
  if (duplicateTicket.priorityLevel < primaryTicket.priorityLevel) {
    primaryTicket.priority = duplicateTicket.priority;
    primaryTicket.priorityLevel = duplicateTicket.priorityLevel;
    await primaryTicket.save();
  }

  await Promise.all([
    logActivity({
      ticketId: duplicateTicket._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'MERGED_AS_DUPLICATE',
      details: `Closed and linked as duplicate of ${primaryTicket.ticketNumber}.`,
    }),
    logActivity({
      ticketId: primaryTicket._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'DUPLICATE_LINKED',
      details: `Linked duplicate ticket ${duplicateTicket.ticketNumber} into this thread.`,
    }),
  ]);

  const populated = await Ticket.findById(duplicateTicket._id)
    .populate(
      'duplicateOf',
      'ticketNumber subject status priority priorityLevel createdAt'
    )
    .populate('assignedTo', 'fullName username email role')
    .lean();

  return enrichTicketMetrics(populated);
};

const dismissDuplicateFlag = async (ticketId, user) => {
  assertDbReady();

  const ticket = await Ticket.findById(ticketId);
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  ticket.isPossibleDuplicate = false;
  ticket.duplicateOf = null;
  ticket.duplicateScore = 0;
  ticket.duplicateReason = '';
  await ticket.save();

  await logActivity({
    ticketId: ticket._id,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'DUPLICATE_DISMISSED',
    details: 'Support staff confirmed this is a distinct issue (not a duplicate).',
  });

  return enrichTicketMetrics(ticket.toObject());
};

/**
 * Jira-Style Ticket Splitting (Executes Agent 1's Multi-Issue Split Recommendation):
 * Spawns linked child tickets in MongoDB for each bundled issue domain.
 */
const splitMultiIssueTicket = async (ticketId, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const parent = await Ticket.findById(ticketId);
  if (!parent) {
    throw new ApiError(404, 'Ticket not found.');
  }

  if (parent.subTickets && parent.subTickets.length > 0) {
    throw new ApiError(400, 'This ticket has already been split into sub-tickets.');
  }

  const context = await AgentContext.findOne({ ticket: parent._id }).lean();
  const detectedIssues = context?.splitAnalysis?.detectedIssues || [];

  if (detectedIssues.length < 2) {
    throw new ApiError(
      400,
      'No multi-issue bundle detected on this ticket. Run AI Support Agents first.'
    );
  }

  const createdSubTickets = [];

  for (const issue of detectedIssues) {
    const subNumber = await generateTicketNumber();
    const subPriority = (issue.urgencyHint || '').toLowerCase().includes('urgent')
      ? 'urgent'
      : (issue.urgencyHint || '').toLowerCase().includes('high')
        ? 'high'
        : parent.priority;
    const subLevel = PRIORITY_LEVEL_MAP[subPriority] || 3;
    const subSubject = `[${issue.category}] ${parent.subject}`.slice(0, 160);
    const subDescription = `Split from parent ticket ${parent.ticketNumber} (${issue.topic}).\n\nOriginal Customer Report:\n${parent.description}`;

    const { embedding, provider: embeddingProvider } = await generateEmbedding(
      `${subSubject} ${issue.category} ${subDescription}`
    );

    const child = await Ticket.create({
      ticketNumber: subNumber,
      subject: subSubject,
      description: subDescription,
      category: issue.category,
      channel: parent.channel,
      priority: subPriority,
      priorityLevel: subLevel,
      status: 'open',
      customer: parent.customer,
      customerName: parent.customerName,
      customerEmail: parent.customerEmail,
      parentTicket: parent._id,
      slaDueAt: calculateSlaDueDate(subPriority),
      embedding,
      embeddingProvider,
    });

    await Message.create({
      ticket: child._id,
      sender: parent.customer,
      senderName: parent.customerName,
      senderRole: 'customer',
      body: subDescription,
      isInternalNote: false,
      isAiDraft: false,
      approvalStatus: 'none',
    });

    await logActivity({
      ticketId: child._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'TICKET_SPLIT_CREATED',
      details: `Created linked sub-ticket for "${issue.category}" from parent ${parent.ticketNumber}.`,
    });

    createdSubTickets.push(child);
  }

  parent.subTickets = createdSubTickets.map((c) => c._id);
  if (parent.status === 'open') {
    parent.status = 'in_progress';
  }
  await parent.save();

  const summaryList = createdSubTickets
    .map((c) => `${c.ticketNumber} (${c.category})`)
    .join(', ');

  await Message.create({
    ticket: parent._id,
    sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
    senderName: user.fullName || user.username,
    senderRole: user.role,
    body: `[Multi-Issue Split Executed] Created linked sub-tickets for separate team queues: ${summaryList}.`,
    isInternalNote: true,
    isAiDraft: false,
    approvalStatus: 'none',
  });

  await logActivity({
    ticketId: parent._id,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'TICKET_SPLIT_EXECUTED',
    details: `Split bundled ticket into linked sub-tickets: ${summaryList}.`,
  });

  const populatedParent = await Ticket.findById(parent._id)
    .select('-embedding')
    .populate('subTickets', 'ticketNumber subject category status priority priorityLevel')
    .lean();

  return {
    parentTicket: enrichTicketMetrics(populatedParent),
    subTickets: createdSubTickets.map((c) => enrichTicketMetrics(c.toObject())),
  };
};

/**
 * Support Staff Bulk Spam-Duplicate Merger:
 * Finds all active/open tickets that share the EXACT same customerName + customerEmail
 * AND the same/near-identical subject+description, keeps the oldest as ONE master ticket,
 * and merges & closes all duplicates into it!
 */
const mergeAllSpamDuplicates = async (user) => {
  assertDbReady();

  const activeTickets = await Ticket.find({
    status: { $nin: ['closed', 'resolved'] },
    resolution: { $ne: 'duplicate' },
  }).sort({ createdAt: 1 });

  // Group strictly by customerName + customerEmail + normalized subject & description
  const groups = new Map();

  for (const t of activeTickets) {
    const normName = (t.customerName || '').trim().toLowerCase();
    const normEmail = (t.customerEmail || '').trim().toLowerCase();
    const normSubject = (t.subject || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ');
    const normDesc = (t.description || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ');

    const key = `${normName}||${normEmail}||${normSubject}||${normDesc}`;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(t);
  }

  let totalMerged = 0;
  const mergedSummaries = [];

  for (const [, bucket] of groups.entries()) {
    if (bucket.length < 2) continue;

    // Keep the earliest raised ticket as the ONE master ticket
    const primary = bucket[0];
    const duplicates = bucket.slice(1);
    const mergedNumbers = [];

    for (const dup of duplicates) {
      dup.status = 'closed';
      dup.resolution = 'duplicate';
      dup.isPossibleDuplicate = true;
      dup.duplicateOf = primary._id;
      dup.duplicateScore = 100;
      dup.duplicateReason = `Auto-merged spam duplicate into ${primary.ticketNumber} (exact same Name: ${primary.customerName}, Email: ${primary.customerEmail}, and message).`;
      await dup.save();

      await Message.create({
        ticket: dup._id,
        sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
        senderName: user.fullName || user.username,
        senderRole: user.role,
        body: `This duplicate ticket was merged into ${primary.ticketNumber} ("${primary.subject}"). All updates will be handled in ${primary.ticketNumber}.`,
        isInternalNote: false,
        isAiDraft: false,
        approvalStatus: 'none',
      });

      await logActivity({
        ticketId: dup._id,
        actor: user.id,
        actorName: user.fullName || user.username,
        actorRole: user.role,
        action: 'MERGED_AS_DUPLICATE',
        details: `Bulk-merged into single primary ticket ${primary.ticketNumber} (verified same customer name & email).`,
      });

      mergedNumbers.push(dup.ticketNumber);
      totalMerged += 1;
    }

    // Add ONE clean consolidated note on the primary ticket
    await Message.create({
      ticket: primary._id,
      sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
      senderName: user.fullName || user.username,
      senderRole: user.role,
      body: `[Spam Duplicates Consolidated] Merged ${mergedNumbers.length} duplicate ticket(s) (${mergedNumbers.join(
        ', '
      )}) from ${primary.customerName} (${primary.customerEmail}) into this single active ticket.`,
      isInternalNote: true,
      isAiDraft: false,
      approvalStatus: 'none',
    });

    await logActivity({
      ticketId: primary._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'SPAM_DUPLICATES_MERGED',
      details: `Consolidated ${mergedNumbers.length} duplicate spam ticket(s) (${mergedNumbers.join(', ')}) into ${primary.ticketNumber}.`,
    });

    mergedSummaries.push({
      primaryTicketId: primary._id,
      primaryTicketNumber: primary.ticketNumber,
      customerName: primary.customerName,
      customerEmail: primary.customerEmail,
      mergedCount: mergedNumbers.length,
      mergedTicketNumbers: mergedNumbers,
    });
  }

  return {
    totalMerged,
    groupsConsolidated: mergedSummaries.length,
    summaries: mergedSummaries,
  };
};

module.exports = {
  createTicket,
  getTickets,
  getTicketById,
  addReplyToTicket,
  updateTicket,
  findSimilarBeforeCreate,
  mergeDuplicateTicket,
  mergeAllSpamDuplicates,
  dismissDuplicateFlag,
  splitMultiIssueTicket,
  rankSimilarTickets,
  enrichTicketMetrics,
  evaluateUrgencySignals,
};
