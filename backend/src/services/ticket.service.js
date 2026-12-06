const mongoose = require('mongoose');
const {
  Ticket,
  TICKET_PRIORITIES,
  PRIORITY_LEVEL_MAP,
  LEVEL_TO_PRIORITY_MAP,
  TICKET_CHANNELS,
} = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { logActivity, getTicketActivities } = require('./activity.service');
const { isDbConnected } = require('../config/db');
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
]);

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

const calculateSlaDueDate = (priority) => {
  const hours = SLA_HOURS_BY_PRIORITY[priority] || 24;
  return new Date(Date.now() + hours * 60 * 60 * 1000);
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

const extractKeywords = (text = '') =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));

/**
 * Duplicate Detection (Phase 1 Deterministic Baseline):
 * Tokenization + Stop-Word Filtering + Jaccard Similarity + Same-Category Boost.
 * Formula: Jaccard(A, B) = |A ∩ B| / |A ∪ B|
 */
const findPotentialDuplicate = async (
  customerId,
  subject,
  description,
  category
) => {
  const recentCustomerTickets = await Ticket.find({ customer: customerId })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  if (!recentCustomerTickets.length) return null;

  const incomingSet = new Set(extractKeywords(`${subject} ${description}`));
  if (!incomingSet.size) return null;

  let bestMatch = null;
  let bestScore = 0;

  for (const prev of recentCustomerTickets) {
    const prevSet = new Set(
      extractKeywords(`${prev.subject} ${prev.description}`)
    );
    if (!prevSet.size) continue;

    const intersection = [...incomingSet].filter((w) => prevSet.has(w));
    if (!intersection.length) continue;

    const unionSize = new Set([...incomingSet, ...prevSet]).size;
    const jaccard = intersection.length / unionSize;
    const sameCategory =
      (prev.category || '').toLowerCase() === (category || '').toLowerCase();

    // Weighted similarity percentage (0..100): Jaccard base + 15% boost for identical category
    const similarityPct = Math.min(
      100,
      Math.round(jaccard * 100 + (sameCategory ? 15 : 0))
    );

    const isMatch =
      similarityPct >= 35 ||
      intersection.length >= 2 ||
      (sameCategory && intersection.length >= 1);

    if (isMatch && similarityPct > bestScore) {
      bestScore = similarityPct;
      bestMatch = {
        ticket: prev,
        score: similarityPct,
        sharedWords: intersection.slice(0, 5),
      };
    }
  }

  return bestMatch;
};

const attachPriorityLevel = (ticket) => {
  if (!ticket) return ticket;
  return {
    ...ticket,
    priorityLevel:
      ticket.priorityLevel || PRIORITY_LEVEL_MAP[ticket.priority] || 3,
  };
};

const createTicket = async (payload, user) => {
  assertDbReady();

  const subject = (payload.subject || '').trim();
  const description = (payload.description || '').trim();
  const priority = normalizePriority(payload.priority ?? payload.priorityLevel);
  const priorityLevel = PRIORITY_LEVEL_MAP[priority];
  const channel = TICKET_CHANNELS.includes(payload.channel)
    ? payload.channel
    : 'web_portal';

  const rawCategory = (payload.category || '').trim();
  const category = rawCategory.length >= 2 ? rawCategory.slice(0, 60) : 'Login & Access';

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

  const ticketNumber = await generateTicketNumber();
  const slaDueAt = calculateSlaDueDate(priority);

  const duplicateMatch = await findPotentialDuplicate(
    user.id,
    subject,
    description,
    category
  );

  const ticket = await Ticket.create({
    ticketNumber,
    subject,
    description,
    category,
    channel,
    priority,
    priorityLevel,
    status: 'open',
    customer: user.id,
    customerName: user.fullName || user.username,
    customerEmail: user.email,
    slaDueAt,
    isPossibleDuplicate: Boolean(duplicateMatch),
    duplicateOf: duplicateMatch ? duplicateMatch.ticket._id : null,
    duplicateScore: duplicateMatch ? duplicateMatch.score : 0,
    duplicateReason: duplicateMatch
      ? `${duplicateMatch.score}% similarity with ${duplicateMatch.ticket.ticketNumber} ("${duplicateMatch.ticket.subject}") — matched keywords: ${duplicateMatch.sharedWords.join(', ')}`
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

  if (duplicateMatch) {
    await logActivity({
      ticketId: ticket._id,
      actorName: 'System Triage',
      actorRole: 'system',
      action: 'DUPLICATE_DETECTED',
      details: ticket.duplicateReason,
    });
  }

  const populated = await Ticket.findById(ticket._id)
    .populate('duplicateOf', 'ticketNumber subject status priority priorityLevel createdAt')
    .populate('assignedTo', 'fullName username email role')
    .lean();

  return attachPriorityLevel(populated);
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
    const normalized = normalizePriority(query.priority);
    filter.priority = normalized;
  }

  if (query.category && query.category !== 'all') {
    filter.category = new RegExp(`^${query.category.trim()}$`, 'i');
  }

  if (query.channel && query.channel !== 'all') {
    filter.channel = query.channel;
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
      ];
    }
  }

  // Sort by Priority Queue (1 -> 2 -> 3 -> 4, then earliest SLA) or newest first
  const sortOrder =
    query.sort === 'priority'
      ? { priorityLevel: 1, slaDueAt: 1, createdAt: -1 }
      : { createdAt: -1 };

  const rawTickets = await Ticket.find(filter)
    .populate('duplicateOf', 'ticketNumber subject status priority priorityLevel createdAt')
    .populate('assignedTo', 'fullName username email role')
    .sort(sortOrder)
    .lean();

  const tickets = rawTickets.map(attachPriorityLevel);

  const baseScope = user.role === 'customer' ? { customer: user.id } : {};
  const allScoped = await Ticket.find(baseScope)
    .select('status priority isPossibleDuplicate')
    .lean();

  const summary = {
    total: allScoped.length,
    open: allScoped.filter((t) => t.status === 'open').length,
    inProgress: allScoped.filter(
      (t) => t.status === 'in_progress' || t.status === 'pending_approval'
    ).length,
    urgent: allScoped.filter(
      (t) =>
        t.priority === 'urgent' &&
        t.status !== 'resolved' &&
        t.status !== 'closed'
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
    .populate('duplicateOf', 'ticketNumber subject status priority priorityLevel createdAt')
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

  const [messages, activities] = await Promise.all([
    Message.find(messageFilter).sort({ createdAt: 1 }).lean(),
    getTicketActivities(rawTicket._id),
  ]);

  return { ticket: attachPriorityLevel(rawTicket), messages, activities };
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

module.exports = {
  createTicket,
  getTickets,
  getTicketById,
  addReplyToTicket,
};
