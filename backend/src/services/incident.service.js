const mongoose = require('mongoose');
const { Incident, INCIDENT_STATUSES } = require('../models/Incident.model');
const { Ticket } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { logActivity } = require('./activity.service');
const { isDbConnected } = require('../config/db');
const { cosineSimilarity, generateEmbedding } = require('../utils/embedding');
const { callGeminiText } = require('../utils/geminiClient');
const ApiError = require('../utils/ApiError');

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
  'issue',
  'problem',
  'help',
  'please',
]);

const assertDbReady = () => {
  if (!isDbConnected()) {
    throw new ApiError(503, 'Database is not connected.');
  }
};

const tokenize = (text = '') =>
  new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  );

const jaccard = (setA, setB) => {
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
};

const computePairwiseIncidentSimilarity = (ticketA, ticketB) => {
  const subjTokensA = tokenize(ticketA.subject);
  const subjTokensB = tokenize(ticketB.subject);
  const fullTokensA = tokenize(`${ticketA.subject} ${ticketA.description}`);
  const fullTokensB = tokenize(`${ticketB.subject} ${ticketB.description}`);

  const subjectJaccard = jaccard(subjTokensA, subjTokensB);
  const fullJaccard = jaccard(fullTokensA, fullTokensB);
  const lexicalScore = Math.round(Math.max(subjectJaccard, fullJaccard) * 100);

  let vectorScore = 0;
  let usedDense = false;
  if (
    Array.isArray(ticketA.embedding) &&
    Array.isArray(ticketB.embedding) &&
    ticketA.embedding.length > 0 &&
    ticketA.embedding.length === ticketB.embedding.length
  ) {
    vectorScore = Math.round(
      cosineSimilarity(ticketA.embedding, ticketB.embedding) * 100
    );
    usedDense =
      ticketA.embeddingProvider &&
      ticketA.embeddingProvider !== 'local-semantic-128d';
  }

  const sameSubjectExact =
    (ticketA.subject || '').trim().toLowerCase() ===
    (ticketB.subject || '').trim().toLowerCase();

  const isRelated =
    sameSubjectExact ||
    subjectJaccard >= 0.55 ||
    fullJaccard >= 0.45 ||
    (usedDense ? vectorScore >= 82 : vectorScore >= 72);

  const combinedScore = sameSubjectExact
    ? 99
    : Math.max(
        lexicalScore,
        vectorScore ? Math.round(vectorScore * 0.6 + lexicalScore * 0.4) : lexicalScore
      );

  return { isRelated, combinedScore, vectorScore, lexicalScore };
};

const generateIncidentNumber = async () => {
  const latest = await Incident.findOne({})
    .sort({ createdAt: -1 })
    .select('incidentNumber')
    .lean();

  let nextNum = 101;
  if (latest?.incidentNumber) {
    const m = latest.incidentNumber.match(/INC-(\d+)/);
    if (m) nextNum = parseInt(m[1], 10) + 1;
  }

  let candidate = `INC-${nextNum}`;
  while (await Incident.exists({ incidentNumber: candidate })) {
    nextNum += 1;
    candidate = `INC-${nextNum}`;
  }
  return candidate;
};

/**
 * STAGE 1: Automatic Cross-Customer Spike Detection (Vector RAG + Lexical Clustering)
 * Groups active, unlinked tickets where >= 2 DISTINCT customers report the same issue.
 */
const detectCrossCustomerClusters = async () => {
  assertDbReady();

  const activeUnlinked = await Ticket.find({
    status: { $nin: ['resolved', 'closed'] },
    resolution: { $ne: 'duplicate' },
    incident: null,
  })
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  if (activeUnlinked.length < 2) return [];

  const visited = new Set();
  const clusters = [];

  for (let i = 0; i < activeUnlinked.length; i += 1) {
    const seed = activeUnlinked[i];
    if (visited.has(seed._id.toString())) continue;

    const group = [seed];
    const similarityScores = [];
    visited.add(seed._id.toString());

    for (let j = i + 1; j < activeUnlinked.length; j += 1) {
      const candidate = activeUnlinked[j];
      if (visited.has(candidate._id.toString())) continue;

      const sim = computePairwiseIncidentSimilarity(seed, candidate);
      if (sim.isRelated) {
        group.push(candidate);
        similarityScores.push(sim.combinedScore);
        visited.add(candidate._id.toString());
      }
    }

    // Must affect >= 2 DISTINCT customers (different email addresses) to be a Major Incident!
    const distinctEmails = [
      ...new Set(
        group
          .map((t) => (t.customerEmail || '').trim().toLowerCase())
          .filter(Boolean)
      ),
    ];

    if (distinctEmails.length >= 2) {
      const avgSimilarity = similarityScores.length
        ? Math.round(
            similarityScores.reduce((a, b) => a + b, 0) /
              similarityScores.length
          )
        : 95;

      clusters.push({
        clusterKey: seed._id.toString(),
        suggestedTitle: seed.subject,
        category: seed.category || 'Bug / Crash',
        affectedCustomersCount: distinctEmails.length,
        affectedTicketCount: group.length,
        distinctCustomerEmails: distinctEmails,
        avgSimilarityPct: avgSimilarity,
        tickets: group.map((t) => ({
          _id: t._id,
          ticketNumber: t.ticketNumber,
          subject: t.subject,
          customerName: t.customerName,
          customerEmail: t.customerEmail,
          priority: t.priority,
          priorityLevel: t.priorityLevel || 3,
          status: t.status,
          createdAt: t.createdAt,
        })),
      });
    }
  }

  return clusters.sort(
    (a, b) => b.affectedCustomersCount - a.affectedCustomersCount
  );
};

const findMatchingIncidentByStatus = async (subject = '', description = '', resolvedOnly = false) => {
  if (!isDbConnected() || subject.trim().length < 4) return null;

  const filter = resolvedOnly
    ? { status: 'resolved' }
    : { status: { $ne: 'resolved' } };

  const candidates = await Incident.find(filter)
    .sort({ createdAt: -1 })
    .limit(15)
    .lean();

  if (!candidates.length) return null;

  const incomingTokens = tokenize(`${subject} ${description}`);

  for (const inc of candidates) {
    const incTokens = tokenize(`${inc.title} ${inc.summary}`);
    const score = jaccard(incomingTokens, incTokens);
    const exactMatch =
      inc.title.toLowerCase().includes(subject.trim().toLowerCase()) ||
      subject.trim().toLowerCase().includes(inc.title.toLowerCase());

    if (exactMatch || score >= 0.4) {
      return inc;
    }
  }

  return null;
};

/**
 * Customer Portal Deflection Helper:
 * Checks if an incoming customer subject/description matches an ACTIVE Major Incident (INC-xxx)
 */
const findActiveIncidentMatch = async (subject = '', description = '') => {
  const inc = await findMatchingIncidentByStatus(subject, description, false);
  if (!inc) return null;
  return {
    _id: inc._id,
    incidentNumber: inc.incidentNumber,
    title: inc.title,
    status: inc.status,
    affectedCustomersCount: inc.affectedCustomersCount,
  };
};

/**
 * EVENT-DRIVEN AUTO-INCIDENT & REGRESSION ENGINE
 * Runs automatically whenever a ticket arrives (no manual scan needed!):
 *  Case A: Matches an ACTIVE Incident -> auto-attaches ticket & escalates to P1 Urgent
 *  Case B: >= 2 distinct unlinked customers match -> auto-creates Master Incident INC-xxx
 *          (and if a previously RESOLVED incident matches, marks it as REGRESSION #N!)
 */
const checkAndHandleIncidentOnTicketArrival = async (ticketIdOrDoc) => {
  if (!isDbConnected()) return null;

  const ticket =
    typeof ticketIdOrDoc === 'string' || ticketIdOrDoc instanceof mongoose.Types.ObjectId
      ? await Ticket.findById(ticketIdOrDoc)
      : await Ticket.findById(ticketIdOrDoc._id);

  if (!ticket || ticket.incident || ticket.status === 'resolved' || ticket.status === 'closed') {
    return null;
  }

  const urgentSla = new Date(Date.now() + 60 * 60 * 1000);

  // Case A: Already an ACTIVE Master Incident for this exact outage -> auto-link immediately
  const activeIncDoc = await findMatchingIncidentByStatus(
    ticket.subject,
    ticket.description,
    false
  );

  if (activeIncDoc) {
    const inc = await Incident.findById(activeIncDoc._id);
    if (inc && inc.status !== 'resolved') {
      const alreadyLinked = inc.linkedTickets.some(
        (id) => id.toString() === ticket._id.toString()
      );
      if (!alreadyLinked) {
        inc.linkedTickets.push(ticket._id);
      }

      const normEmail = (ticket.customerEmail || '').trim().toLowerCase();
      if (normEmail && !inc.affectedCustomerEmails.includes(normEmail)) {
        inc.affectedCustomerEmails.push(normEmail);
        inc.affectedCustomersCount = inc.affectedCustomerEmails.length;
      }
      await inc.save();

      ticket.incident = inc._id;
      if (ticket.priorityLevel > 1) {
        ticket.priority = 'urgent';
        ticket.priorityLevel = 1;
        ticket.autoEscalated = true;
        ticket.escalationReason = `Auto-escalated to Priority 1 (URGENT): Auto-linked to active Major Incident ${inc.incidentNumber}.`;
        ticket.slaDueAt = urgentSla;
      }
      if (ticket.status === 'open') {
        ticket.status = 'in_progress';
      }
      await ticket.save();

      await logActivity({
        ticketId: ticket._id,
        actorName: 'Incident Spike Engine',
        actorRole: 'system',
        action: 'AUTO_LINKED_TO_INCIDENT',
        details: `Automatically linked to active Major Incident ${inc.incidentNumber} (${inc.affectedCustomersCount} customers affected).`,
      });

      return { action: 'attached_to_active', incident: inc };
    }
  }

  // Case B: Check if >= 2 distinct customers now have matching active unlinked tickets
  const clusters = await detectCrossCustomerClusters();
  const matchingCluster = clusters.find((c) =>
    c.tickets.some((t) => t._id.toString() === ticket._id.toString())
  );

  if (!matchingCluster) return null;

  // Check if this is a REGRESSION of a previously resolved incident (e.g., broke again 10h later!)
  const priorResolved = await findMatchingIncidentByStatus(
    matchingCluster.suggestedTitle,
    ticket.description,
    true
  );

  const incidentNumber = await generateIncidentNumber();
  const recurrenceCount = priorResolved
    ? (priorResolved.recurrenceCount || 1) + 1
    : 1;
  const isRegression = Boolean(priorResolved);

  const summary = isRegression
    ? `REGRESSION #${recurrenceCount} of resolved incident ${priorResolved.incidentNumber}. Issue recurred affecting ${matchingCluster.affectedCustomersCount} distinct customers. Previous resolution note: "${priorResolved.summary}"`
    : `Auto-detected widespread outage affecting ${matchingCluster.affectedCustomersCount} distinct customers. Escalated to Priority 1.`;

  const newIncident = await Incident.create({
    incidentNumber,
    title: matchingCluster.suggestedTitle,
    summary,
    category: matchingCluster.category,
    severity: 'P1_CRITICAL',
    status: 'investigating',
    linkedTickets: matchingCluster.tickets.map((t) => t._id),
    affectedCustomersCount: matchingCluster.affectedCustomersCount,
    affectedCustomerEmails: matchingCluster.distinctCustomerEmails,
    isRegression,
    recurrenceCount,
    previousIncident: priorResolved ? priorResolved._id : null,
    previousIncidentNumber: priorResolved ? priorResolved.incidentNumber : '',
    createdByName: 'Auto-Incident Spike Engine',
  });

  const clusterTickets = await Ticket.find({
    _id: { $in: matchingCluster.tickets.map((t) => t._id) },
  });

  for (const ct of clusterTickets) {
    ct.incident = newIncident._id;
    if (ct.priorityLevel > 1) {
      ct.priority = 'urgent';
      ct.priorityLevel = 1;
      ct.autoEscalated = true;
      ct.escalationReason = isRegression
        ? `Auto-escalated to Priority 1 (URGENT): Regression #${recurrenceCount} of ${priorResolved.incidentNumber} (${incidentNumber}).`
        : `Auto-escalated to Priority 1 (URGENT): Auto-triggered Major Incident ${incidentNumber} (${matchingCluster.affectedCustomersCount} customers affected).`;
      ct.slaDueAt = urgentSla;
    }
    if (ct.status === 'open') {
      ct.status = 'in_progress';
    }
    await ct.save();

    await logActivity({
      ticketId: ct._id,
      actorName: 'Incident Spike Engine',
      actorRole: 'system',
      action: isRegression
        ? 'REGRESSION_INCIDENT_TRIGGERED'
        : 'AUTO_INCIDENT_TRIGGERED',
      details: isRegression
        ? `Auto-created Regression Incident ${incidentNumber} (recurrence #${recurrenceCount} of ${priorResolved.incidentNumber}).`
        : `Auto-created Major Incident ${incidentNumber} linking ${matchingCluster.affectedCustomersCount} distinct customers.`,
    });
  }

  return {
    action: isRegression ? 'created_regression_incident' : 'created_incident',
    incident: newIncident,
  };
};

/**
 * STAGE 2: Create ONE Master Incident (INC-101) & Link All Affected Private Tickets
 */
const createIncidentFromCluster = async (payload, user) => {
  assertDbReady();

  const ticketIds = Array.isArray(payload.ticketIds) ? payload.ticketIds : [];
  if (ticketIds.length < 2) {
    throw new ApiError(
      400,
      'At least 2 tickets from different customers are required to create a Major Incident.'
    );
  }

  const tickets = await Ticket.find({
    _id: { $in: ticketIds },
    status: { $nin: ['resolved', 'closed'] },
  });

  const distinctEmails = [
    ...new Set(
      tickets
        .map((t) => (t.customerEmail || '').trim().toLowerCase())
        .filter(Boolean)
    ),
  ];

  if (distinctEmails.length < 2) {
    throw new ApiError(
      400,
      'Major Incidents require at least 2 DIFFERENT customer emails. For the same customer, use "Merge Spam Duplicates" instead.'
    );
  }

  const incidentNumber = await generateIncidentNumber();
  const title = (payload.title || tickets[0].subject || 'Widespread Service Incident').trim();
  const category = (payload.category || tickets[0].category || 'Bug / Crash').trim();
  const summary =
    (payload.summary || '').trim() ||
    `Widespread issue reported by ${distinctEmails.length} distinct customers across ${tickets.length} tickets. Investigating root cause centrally.`;

  const priorResolved = await findMatchingIncidentByStatus(
    title,
    summary,
    true
  );

  const incident = await Incident.create({
    incidentNumber,
    title,
    summary,
    category,
    severity: payload.severity === 'P2_HIGH' ? 'P2_HIGH' : 'P1_CRITICAL',
    status: 'investigating',
    linkedTickets: tickets.map((t) => t._id),
    affectedCustomersCount: distinctEmails.length,
    affectedCustomerEmails: distinctEmails,
    isRegression: Boolean(priorResolved),
    recurrenceCount: priorResolved ? (priorResolved.recurrenceCount || 1) + 1 : 1,
    previousIncident: priorResolved ? priorResolved._id : null,
    previousIncidentNumber: priorResolved ? priorResolved.incidentNumber : '',
    createdByName: user?.fullName || user?.username || 'Support Staff',
  });

  // Link each customer's private ticket to INC-xxx & auto-escalate to Priority 1 (Urgent)
  const urgentSla = new Date(Date.now() + 60 * 60 * 1000);

  for (const t of tickets) {
    t.incident = incident._id;
    if (t.priorityLevel > 1) {
      t.priority = 'urgent';
      t.priorityLevel = 1;
      t.autoEscalated = true;
      t.escalationReason = `Auto-escalated to Priority 1 (URGENT): Linked to Major Incident ${incidentNumber} affecting ${distinctEmails.length} customers.`;
      t.slaDueAt = urgentSla;
    }
    if (t.status === 'open') {
      t.status = 'in_progress';
    }
    await t.save();

    await logActivity({
      ticketId: t._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'LINKED_TO_MAJOR_INCIDENT',
      details: `Linked to Master Incident ${incidentNumber} ("${title}") affecting ${distinctEmails.length} customers. Private thread preserved.`,
    });
  }

  return Incident.findById(incident._id)
    .populate(
      'linkedTickets',
      'ticketNumber subject customerName customerEmail status priority priorityLevel createdAt'
    )
    .lean();
};

/**
 * STAGE 3: Update Root-Cause Investigation Progress Once Inside Master Incident
 */
const updateIncident = async (incidentId, payload, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new ApiError(400, 'Invalid incident ID.');
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) {
    throw new ApiError(404, 'Incident not found.');
  }

  if (incident.status === 'resolved') {
    throw new ApiError(400, 'Resolved incidents cannot be modified.');
  }

  if (payload.status && INCIDENT_STATUSES.includes(payload.status) && payload.status !== 'resolved') {
    incident.status = payload.status;
  }

  if (typeof payload.summary === 'string' && payload.summary.trim()) {
    incident.summary = payload.summary.trim();
  }

  await incident.save();

  return Incident.findById(incident._id)
    .populate(
      'linkedTickets',
      'ticketNumber subject customerName customerEmail status priority priorityLevel createdAt'
    )
    .lean();
};

/**
 * Optional AI Broadcast Draft Helper (Gemini LLM with clean fallback)
 */
const draftIncidentBroadcast = async (incidentId) => {
  assertDbReady();

  const incident = await Incident.findById(incidentId).lean();
  if (!incident) {
    throw new ApiError(404, 'Incident not found.');
  }

  const llmRes = await callGeminiText({
    systemPrompt:
      'You are an Incident Communications Specialist. Draft a clear, empathetic, professional resolution broadcast message (under 100 words) to be sent privately to every customer affected by a resolved service outage. Plain text only.',
    userPrompt: `Incident Number: ${incident.incidentNumber}
Issue Title: ${incident.title}
Category: ${incident.category}
Root Cause / Fix Summary: ${incident.summary}
Affected Customers: ${incident.affectedCustomersCount}

Write the resolution broadcast message informing customers the issue is now fixed and asking them to refresh and reply if they still see any problem.`,
    temperature: 0.2,
    maxOutputTokens: 250,
  });

  const draft =
    llmRes?.text ||
    `Hello,\n\nWe are pleased to let you know that the widespread issue "${incident.title}" (tracked under ${incident.incidentNumber}) has now been fully resolved by our engineering team.\n\nRoot cause summary: ${incident.summary}\n\nPlease refresh your browser or sign in again to continue working normally. If you still experience any issue, reply directly to this ticket and our team will assist immediately.\n\nThank you for your patience,\nCustomer Support & Engineering Team`;

  return {
    draft,
    provider: llmRes?.model || 'Incident Template Synthesizer',
  };
};

/**
 * STAGE 4: 1-Click Broadcast Reply & Bulk Close ALL Linked Customer Tickets
 * Preserves 100% customer privacy by posting into each customer's own private thread.
 */
const resolveIncidentAndBroadcast = async (incidentId, payload, user) => {
  assertDbReady();

  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new ApiError(400, 'Invalid incident ID.');
  }

  const resolutionMessage = (payload.resolutionMessage || '').trim();
  if (resolutionMessage.length < 10) {
    throw new ApiError(
      400,
      'Please enter a clear resolution broadcast message (at least 10 characters) to send to affected customers.'
    );
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) {
    throw new ApiError(404, 'Incident not found.');
  }

  if (incident.status === 'resolved') {
    throw new ApiError(400, 'This incident is already resolved.');
  }

  const linkedTickets = await Ticket.find({
    _id: { $in: incident.linkedTickets },
  });

  let resolvedCount = 0;

  for (const ticket of linkedTickets) {
    // Post approved broadcast message privately into THIS customer's thread
    await Message.create({
      ticket: ticket._id,
      sender: mongoose.Types.ObjectId.isValid(user.id) ? user.id : null,
      senderName: `${user.fullName || user.username} (${incident.incidentNumber} Broadcast)`,
      senderRole: user.role,
      body: resolutionMessage,
      isInternalNote: false,
      isAiDraft: false,
      approvalStatus: 'approved',
    });

    // Reject any stale pending AI draft on the resolved ticket
    await Message.updateMany(
      { ticket: ticket._id, isAiDraft: true, approvalStatus: 'pending' },
      { $set: { approvalStatus: 'rejected' } }
    );

    ticket.status = 'resolved';
    ticket.resolution = 'fixed';
    await ticket.save();

    await logActivity({
      ticketId: ticket._id,
      actor: user.id,
      actorName: user.fullName || user.username,
      actorRole: user.role,
      action: 'INCIDENT_BULK_RESOLVED',
      details: `Resolved & notified via Major Incident ${incident.incidentNumber} broadcast.`,
    });

    resolvedCount += 1;
  }

  incident.status = 'resolved';
  incident.resolutionMessage = resolutionMessage;
  incident.resolvedByName = user.fullName || user.username;
  incident.resolvedAt = new Date();
  await incident.save();

  const populated = await Incident.findById(incident._id)
    .populate(
      'linkedTickets',
      'ticketNumber subject customerName customerEmail status priority priorityLevel createdAt'
    )
    .lean();

  return {
    incident: populated,
    resolvedCount,
    notifiedCustomers: incident.affectedCustomersCount,
  };
};

const listIncidentsOverview = async () => {
  assertDbReady();

  const [detectedClusters, allIncidents] = await Promise.all([
    detectCrossCustomerClusters(),
    Incident.find({})
      .populate(
        'linkedTickets',
        'ticketNumber subject customerName customerEmail status priority priorityLevel createdAt'
      )
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const activeIncidents = allIncidents.filter((i) => i.status !== 'resolved');
  const resolvedIncidents = allIncidents.filter((i) => i.status === 'resolved');

  return {
    detectedClusters,
    activeIncidents,
    resolvedIncidents,
  };
};

module.exports = {
  detectCrossCustomerClusters,
  findActiveIncidentMatch,
  checkAndHandleIncidentOnTicketArrival,
  createIncidentFromCluster,
  updateIncident,
  draftIncidentBroadcast,
  resolveIncidentAndBroadcast,
  listIncidentsOverview,
};
