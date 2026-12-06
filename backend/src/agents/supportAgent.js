const mongoose = require('mongoose');
const { Ticket, PRIORITY_LEVEL_MAP } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { AgentContext } = require('../models/AgentContext.model');
const { logActivity } = require('../services/activity.service');
const { runIntakeSplitterAgent } = require('./tools/intakeSplitter.agent');
const { runClassifierAgent } = require('./tools/classifier.agent');
const { searchTicketHistoryTool } = require('./tools/searchHistory.tool');
const { searchKnowledgeBaseTool } = require('./tools/searchKb.tool');
const { createDraftReplyTool } = require('./tools/draftReply.tool');
const { SYSTEM_PROMPT } = require('./prompts/systemPrompt');
const { buildTriagePrompt } = require('./prompts/triagePrompt');
const ApiError = require('../utils/ApiError');

/**
 * Optional live LLM call via Gemini 2.0 Flash when GEMINI_API_KEY / AI_API_KEY is set.
 * Deterministic temperature (0.2) to keep responses grounded and predictable.
 */
const generateWithGeminiIfConfigured = async (promptText) => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
  if (!apiKey || apiKey === 'your_ai_api_key_here') {
    return null;
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 450 },
      }),
    });

    if (!response.ok) return null;
    const json = await response.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch {
    return null;
  }
};

const synthesizeGroundedDraft = ({
  ticket,
  classification,
  historyResult,
  kbResult,
}) => {
  const firstName = (ticket.customerName || 'there').split(' ')[0];
  const topArticle = kbResult.articles[0] || null;
  const lines = [`Hi ${firstName},`, ''];

  if (historyResult.isLikelyDuplicate && historyResult.topMatch) {
    const prev = historyResult.topMatch;
    lines.push(
      `Thank you for contacting us about ${ticket.ticketNumber}. We reviewed your ticket history and saw this matches your earlier ticket ${prev.ticketNumber} ("${prev.subject}") with ${prev.score}% confidence. We are linking both tickets under our ${classification.routingQueue} so you receive one unified resolution without further delay.`
    );
  } else {
    lines.push(
      `Thank you for reaching out regarding ${ticket.ticketNumber} ("${ticket.subject}"). Your request has been routed to our ${classification.routingQueue} at Priority ${classification.recommendedLevel} (${classification.recommendedPriority.toUpperCase()}).`
    );
  }

  lines.push('');

  if (topArticle && topArticle.resolutionSteps.length > 0) {
    lines.push(
      `Based on our help guide "${topArticle.title}" (${topArticle.articleCode}), please try these verified steps:`
    );
    topArticle.resolutionSteps.slice(0, 3).forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
  } else {
    lines.push(
      'Our support specialists are reviewing the details you shared. In the meantime, please try refreshing your session or testing in an incognito browser window and let us know if the error changes.'
    );
  }

  lines.push('');
  lines.push(
    'Please reply directly to this ticket if the issue persists so we can escalate immediately without needing a new ticket.'
  );
  lines.push('');
  lines.push('Best regards,');
  lines.push('Customer Support Team');

  return lines.join('\n');
};

/**
 * Deterministic Multi-Agent State-Graph Orchestrator
 * Fixed execution order with MongoDB-persisted Global Context (`AgentContext`):
 *   Stage 1: Intake & Splitter Agent   -> SPLIT_COMPLETE
 *   Stage 2: Classifier & Router Agent -> CLASSIFIED
 *   Stage 3: RAG History Agent         -> RAG_HISTORY_DONE
 *   Stage 4: RAG Knowledge Base Agent  -> RAG_KB_DONE
 *   Stage 5: Draft & Verifier Agent    -> DRAFT_VERIFIED -> PENDING_APPROVAL
 *   Stage 6: Hard Human Approval Gate  (Support Agent approves/rejects)
 */
const runSupportAgentOnTicket = async (ticketId, actorUser) => {
  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const ticket = await Ticket.findById(ticketId);
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  // Initialize or reset the Global Context persisted in MongoDB for deterministic replay
  let context = await AgentContext.findOne({ ticket: ticket._id });
  if (!context) {
    context = new AgentContext({
      ticket: ticket._id,
      ticketNumber: ticket.ticketNumber,
      customer: ticket.customer,
    });
  }
  context.currentStage = 'INTAKE';
  context.executionTrace = [];
  await context.save();

  // ── STAGE 1: Intake & Ticket Splitter Agent ──
  let t0 = Date.now();
  const intakeOut = await runIntakeSplitterAgent(ticket);
  context.ticketSummary = intakeOut.ticketSummary;
  context.splitAnalysis = intakeOut.splitAnalysis;
  context.currentStage = 'SPLIT_COMPLETE';
  context.executionTrace.push({
    stepNumber: 1,
    agentName: 'Intake & Splitter Agent',
    stage: 'SPLIT_COMPLETE',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - t0),
    summary: intakeOut.traceSummary,
    timestamp: new Date(),
  });
  await context.save();

  // ── STAGE 2: Classifier, Sentiment & Priority Router Agent ──
  t0 = Date.now();
  const classOut = await runClassifierAgent(ticket, context);
  context.classification = classOut.classification;
  context.currentStage = 'CLASSIFIED';
  context.executionTrace.push({
    stepNumber: 2,
    agentName: 'Classifier & Priority Agent',
    stage: 'CLASSIFIED',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - t0),
    summary: classOut.traceSummary,
    timestamp: new Date(),
  });
  await context.save();

  // ── STAGE 3: RAG Duplicate History Agent (MongoDB Vector + Lexical) ──
  t0 = Date.now();
  const historyResult = await searchTicketHistoryTool(ticket);
  context.ragHistory = {
    embeddingProvider: historyResult.embeddingProvider,
    searchedCount: historyResult.totalPastTickets,
    isDuplicate: historyResult.isLikelyDuplicate,
    duplicateOfTicketId: historyResult.topMatch?.ticketId || null,
    duplicateOfTicketNumber: historyResult.topMatch?.ticketNumber || '',
    duplicateOfSubject: historyResult.topMatch?.subject || '',
    similarityScore: historyResult.topMatch?.score || 0,
    vectorScore: historyResult.topMatch?.vectorScore || 0,
    lexicalScore: historyResult.topMatch?.lexicalScore || 0,
    matchedKeywords: historyResult.topMatch?.sharedWords || [],
    reason: historyResult.summary,
  };
  context.currentStage = 'RAG_HISTORY_DONE';
  context.executionTrace.push({
    stepNumber: 3,
    agentName: 'RAG History Agent',
    stage: 'RAG_HISTORY_DONE',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - t0),
    summary: historyResult.summary,
    timestamp: new Date(),
  });
  await context.save();

  // ── STAGE 4: RAG Knowledge Base Retrieval Agent (MongoDB Vector + Tag) ──
  t0 = Date.now();
  const kbResult = await searchKnowledgeBaseTool(ticket);
  context.ragKnowledge = {
    embeddingProvider: kbResult.embeddingProvider,
    articles: kbResult.articles,
  };
  context.currentStage = 'RAG_KB_DONE';
  context.executionTrace.push({
    stepNumber: 4,
    agentName: 'RAG Knowledge Agent',
    stage: 'RAG_KB_DONE',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - t0),
    summary: kbResult.summary,
    timestamp: new Date(),
  });
  await context.save();

  // ── STAGE 5: Drafting & Verification Agent (Judge–Verify Gate) ──
  t0 = Date.now();
  const promptText = buildTriagePrompt({
    ticket,
    historyResult,
    kbResult,
    urgencyAdvice: context.classification,
  });
  const llmDraft = await generateWithGeminiIfConfigured(promptText);
  const provider = llmDraft ? 'Gemini 2.0 Flash' : 'Deterministic RAG Agent';
  const draftBody =
    llmDraft ||
    synthesizeGroundedDraft({
      ticket,
      classification: context.classification,
      historyResult,
      kbResult,
    });

  const draftResult = await createDraftReplyTool({
    ticket,
    draftBody,
    provider,
    historyResult,
    kbResult,
  });

  context.draftVerification = {
    draftMessageId: draftResult.draftMessage._id,
    provider,
    verificationPassed: draftResult.verification.verificationPassed,
    checks: draftResult.verification.checks,
  };
  context.currentStage = 'PENDING_APPROVAL';
  context.executionTrace.push({
    stepNumber: 5,
    agentName: 'Draft & Verifier Agent',
    stage: 'PENDING_APPROVAL',
    status: draftResult.verification.verificationPassed ? 'completed' : 'warning',
    durationMs: Math.max(1, Date.now() - t0),
    summary: draftResult.summary,
    timestamp: new Date(),
  });
  await context.save();

  // ── Sync Key Outcomes Back to Ticket Document ──
  if (historyResult.isLikelyDuplicate && historyResult.topMatch) {
    ticket.isPossibleDuplicate = true;
    ticket.duplicateOf = historyResult.topMatch.ticketId;
    ticket.duplicateScore = historyResult.topMatch.score;
    ticket.duplicateReason = historyResult.summary;
  }

  if (
    context.classification.needsAutoEscalation &&
    context.classification.recommendedLevel < ticket.priorityLevel
  ) {
    ticket.priority = context.classification.recommendedPriority;
    ticket.priorityLevel = context.classification.recommendedLevel;
    ticket.autoEscalated = true;
    ticket.escalationReason = context.classification.reason;
  }

  if (ticket.status === 'open' || ticket.status === 'in_progress') {
    ticket.status = 'pending_approval';
  }

  ticket.aiSummary = context.ticketSummary.oneLineSummary;
  ticket.aiTriage = {
    ranAt: new Date(),
    provider,
    duplicateVerdict: historyResult.isLikelyDuplicate
      ? `Likely duplicate of ${historyResult.topMatch.ticketNumber} (${historyResult.topMatch.score}% hybrid / ${historyResult.topMatch.vectorScore}% vector)`
      : 'No duplicate found in customer history',
    recommendedPriority: context.classification.recommendedPriority,
    matchedArticles: kbResult.articles.map((a) => ({
      articleId: a.articleId,
      articleCode: a.articleCode,
      title: a.title,
      relevanceScore: a.relevanceScore,
    })),
    toolTrace: context.executionTrace.map((t) => ({
      tool: t.agentName,
      summary: t.summary,
      timestamp: t.timestamp,
    })),
  };

  await ticket.save();

  await logActivity({
    ticketId: ticket._id,
    actor: actorUser?.id || null,
    actorName: actorUser?.fullName || 'SupportDesk Multi-Agent Orchestrator',
    actorRole: 'ai_agent',
    action: 'AI_TRIAGE_COMPLETED',
    details: `5-Agent Deterministic Pipeline completed (${provider}). Stage locked at PENDING_APPROVAL.`,
  });

  return {
    ticketId: ticket._id,
    ticketNumber: ticket.ticketNumber,
    provider,
    aiSummary: ticket.aiSummary,
    agentContext: context.toObject(),
    draftMessage: draftResult.draftMessage,
  };
};

const getTicketAgentContext = async (ticketId) => {
  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }
  return AgentContext.findOne({ ticket: ticketId }).lean();
};

const approveDraftReply = async (messageId, editedBody, user) => {
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    throw new ApiError(400, 'Invalid draft message ID.');
  }

  const draft = await Message.findById(messageId);
  if (!draft || !draft.isAiDraft) {
    throw new ApiError(404, 'AI draft message not found.');
  }

  if (editedBody && editedBody.trim()) {
    draft.body = editedBody.trim();
  }

  draft.approvalStatus = 'approved';
  draft.sender = mongoose.Types.ObjectId.isValid(user.id) ? user.id : null;
  draft.senderName = `${user.fullName || user.username} (AI-Assisted)`;
  draft.senderRole = user.role;
  await draft.save();

  const [ticket, context] = await Promise.all([
    Ticket.findById(draft.ticket),
    AgentContext.findOne({ ticket: draft.ticket }),
  ]);

  if (ticket && ticket.status === 'pending_approval') {
    ticket.status = 'waiting_customer';
    await ticket.save();
  }

  if (context) {
    context.currentStage = 'APPROVED';
    context.executionTrace.push({
      stepNumber: 6,
      agentName: 'Human Approval Gate',
      stage: 'APPROVED',
      status: 'completed',
      durationMs: 0,
      summary: `Approved & sent to customer by ${user.fullName || user.username}.`,
      timestamp: new Date(),
    });
    await context.save();
  }

  await logActivity({
    ticketId: draft.ticket,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'AI_DRAFT_APPROVED',
    details: 'Support employee approved AI-drafted reply and sent to customer.',
  });

  return draft;
};

const rejectDraftReply = async (messageId, user) => {
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    throw new ApiError(400, 'Invalid draft message ID.');
  }

  const draft = await Message.findById(messageId);
  if (!draft || !draft.isAiDraft) {
    throw new ApiError(404, 'AI draft message not found.');
  }

  draft.approvalStatus = 'rejected';
  await draft.save();

  const [ticket, context] = await Promise.all([
    Ticket.findById(draft.ticket),
    AgentContext.findOne({ ticket: draft.ticket }),
  ]);

  if (ticket && ticket.status === 'pending_approval') {
    ticket.status = 'in_progress';
    await ticket.save();
  }

  if (context) {
    context.currentStage = 'REJECTED';
    context.executionTrace.push({
      stepNumber: 6,
      agentName: 'Human Approval Gate',
      stage: 'REJECTED',
      status: 'rejected',
      durationMs: 0,
      summary: `Draft rejected by ${user.fullName || user.username}; manual reply required.`,
      timestamp: new Date(),
    });
    await context.save();
  }

  await logActivity({
    ticketId: draft.ticket,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'AI_DRAFT_REJECTED',
    details: 'Rejected AI draft reply; agent will compose a custom response.',
  });

  return draft;
};

const runBulkAiTriage = async (user) => {
  const untriaged = await Ticket.find({
    status: { $in: ['open', 'in_progress'] },
    'aiTriage.ranAt': null,
  })
    .sort({ priorityLevel: 1, slaDueAt: 1 })
    .limit(10)
    .select('_id ticketNumber')
    .lean();

  const results = [];
  for (const item of untriaged) {
    const res = await runSupportAgentOnTicket(item._id, user);
    results.push({
      ticketId: res.ticketId,
      ticketNumber: res.ticketNumber,
      aiSummary: res.aiSummary,
    });
  }

  return {
    processedCount: results.length,
    results,
  };
};

module.exports = {
  runSupportAgentOnTicket,
  getTicketAgentContext,
  approveDraftReply,
  rejectDraftReply,
  runBulkAiTriage,
};
