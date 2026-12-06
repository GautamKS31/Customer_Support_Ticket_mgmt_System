const mongoose = require('mongoose');
const { Ticket, PRIORITY_LEVEL_MAP } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { logActivity } = require('../services/activity.service');
const { evaluateUrgencySignals } = require('../services/ticket.service');
const { searchTicketHistoryTool } = require('./tools/searchHistory.tool');
const { searchKnowledgeBaseTool } = require('./tools/searchKb.tool');
const { createDraftReplyTool } = require('./tools/draftReply.tool');
const { SYSTEM_PROMPT } = require('./prompts/systemPrompt');
const { buildTriagePrompt } = require('./prompts/triagePrompt');
const ApiError = require('../utils/ApiError');

/**
 * Optional live LLM call via Gemini API if GEMINI_API_KEY or AI_API_KEY is configured in .env.
 * Falls back cleanly to our deterministic tool-grounded synthesizer when no external key is set.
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
        generationConfig: { temperature: 0.3, maxOutputTokens: 450 },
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

const synthesizeToolGroundedDraft = ({ ticket, historyResult, kbResult }) => {
  const customerFirstName = (ticket.customerName || 'there').split(' ')[0];
  const topArticle = kbResult.articles[0] || null;
  const lines = [`Hi ${customerFirstName},`, ''];

  if (historyResult.isLikelyDuplicate && historyResult.topMatch) {
    const prev = historyResult.topMatch;
    lines.push(
      `Thank you for reaching out regarding ${ticket.ticketNumber}. We reviewed your ticket history and noticed this appears closely related to your earlier ticket ${prev.ticketNumber} ("${prev.subject}") — ${prev.score}% similarity match. We are linking both tickets so you receive one unified resolution without further delays.`
    );
  } else {
    lines.push(
      `Thank you for contacting support regarding ${ticket.ticketNumber} ("${ticket.subject}"). We have prioritized your request under Priority ${ticket.priorityLevel} (${ticket.priority.toUpperCase()}) and reviewed our troubleshooting guides for your issue.`
    );
  }

  lines.push('');

  if (topArticle && topArticle.resolutionSteps.length > 0) {
    lines.push(
      `Based on our help article "${topArticle.title}" (${topArticle.articleCode}), please try these quick steps:`
    );
    topArticle.resolutionSteps.slice(0, 3).forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
  } else {
    lines.push(
      'Our engineering support team is reviewing the details you shared. In the meantime, please try refreshing your session or testing in a private browser window and let us know if the error code changes.'
    );
  }

  lines.push('');
  lines.push(
    'Please reply directly to this thread if the issue persists — our support team is actively monitoring this ticket and will escalate immediately if needed.'
  );
  lines.push('');
  lines.push('Best regards,');
  lines.push('Customer Support Team');

  return lines.join('\n');
};

/**
 * Main Agentic AI Orchestrator:
 * Executes 3 application tools in sequence and routes the draft reply for Human-in-the-Loop approval.
 */
const runSupportAgentOnTicket = async (ticketId, actorUser) => {
  if (!mongoose.Types.ObjectId.isValid(ticketId)) {
    throw new ApiError(400, 'Invalid ticket ID format.');
  }

  const ticket = await Ticket.findById(ticketId);
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  const toolTrace = [];

  // Tool 1: Search customer ticket history (Jira similarity engine)
  const historyResult = await searchTicketHistoryTool(ticket);
  toolTrace.push({
    tool: historyResult.toolName,
    summary: historyResult.summary,
    timestamp: new Date(),
  });

  // Tool 2: Search Knowledge Base articles
  const kbResult = await searchKnowledgeBaseTool(ticket);
  toolTrace.push({
    tool: kbResult.toolName,
    summary: kbResult.summary,
    timestamp: new Date(),
  });

  // Evaluate urgency & SLA signals
  const urgencyAdvice = evaluateUrgencySignals(
    ticket.subject,
    ticket.description
  );
  const recommendedPriority = urgencyAdvice
    ? urgencyAdvice.recommendedPriority
    : historyResult.isLikelyDuplicate && ticket.priorityLevel > 2
      ? 'high'
      : ticket.priority;

  toolTrace.push({
    tool: 'evaluate_urgency_sla',
    summary: urgencyAdvice
      ? `Recommended Priority ${PRIORITY_LEVEL_MAP[recommendedPriority]} (${recommendedPriority.toUpperCase()}) — ${urgencyAdvice.reason}`
      : `Confirmed current Priority ${ticket.priorityLevel} (${ticket.priority.toUpperCase()}).`,
    timestamp: new Date(),
  });

  // Synthesize draft reply (Live Gemini API if key provided, else deterministic tool-grounded synthesizer)
  const promptText = buildTriagePrompt({
    ticket,
    historyResult,
    kbResult,
    urgencyAdvice,
  });
  const llmDraft = await generateWithGeminiIfConfigured(promptText);
  const provider = llmDraft ? 'Gemini LLM' : 'Tool-Grounded Agent';
  const draftBody =
    llmDraft ||
    synthesizeToolGroundedDraft({ ticket, historyResult, kbResult });

  // Tool 3: Create pending-approval draft reply
  const draftResult = await createDraftReplyTool({
    ticket,
    draftBody,
    provider,
  });
  toolTrace.push({
    tool: draftResult.toolName,
    summary: draftResult.summary,
    timestamp: new Date(),
  });

  // Update ticket with AI triage metadata
  if (historyResult.isLikelyDuplicate && historyResult.topMatch) {
    ticket.isPossibleDuplicate = true;
    ticket.duplicateOf = historyResult.topMatch.ticketId;
    ticket.duplicateScore = historyResult.topMatch.score;
    ticket.duplicateReason = historyResult.summary;
  }

  if (ticket.status === 'open' || ticket.status === 'in_progress') {
    ticket.status = 'pending_approval';
  }

  ticket.aiSummary = `${historyResult.isLikelyDuplicate ? 'Possible Duplicate' : 'Unique Issue'} | ${
    kbResult.articles[0]
      ? `Matched ${kbResult.articles[0].articleCode}`
      : 'General Triage'
  } | Recommended: Priority ${PRIORITY_LEVEL_MAP[recommendedPriority]} (${recommendedPriority.toUpperCase()})`;

  ticket.aiTriage = {
    ranAt: new Date(),
    provider,
    duplicateVerdict: historyResult.isLikelyDuplicate
      ? `Likely duplicate of ${historyResult.topMatch.ticketNumber} (${historyResult.topMatch.score}% similarity)`
      : 'No duplicate found in customer history',
    recommendedPriority,
    matchedArticles: kbResult.articles.map((a) => ({
      articleId: a.articleId,
      articleCode: a.articleCode,
      title: a.title,
      relevanceScore: a.relevanceScore,
    })),
    toolTrace,
  };

  await ticket.save();

  await logActivity({
    ticketId: ticket._id,
    actor: actorUser?.id || null,
    actorName: actorUser?.fullName || 'SupportDesk AI Agent',
    actorRole: 'ai_agent',
    action: 'AI_TRIAGE_COMPLETED',
    details: `${provider} executed ${toolTrace.length} tools. ${ticket.aiSummary}`,
  });

  return {
    ticketId: ticket._id,
    ticketNumber: ticket.ticketNumber,
    provider,
    aiSummary: ticket.aiSummary,
    aiTriage: ticket.aiTriage,
    draftMessage: draftResult.draftMessage,
  };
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

  const ticket = await Ticket.findById(draft.ticket);
  if (ticket && ticket.status === 'pending_approval') {
    ticket.status = 'waiting_customer';
    await ticket.save();
  }

  await logActivity({
    ticketId: draft.ticket,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'AI_DRAFT_APPROVED',
    details: 'Approved AI-drafted reply and sent response to customer.',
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

  const ticket = await Ticket.findById(draft.ticket);
  if (ticket && ticket.status === 'pending_approval') {
    ticket.status = 'in_progress';
    await ticket.save();
  }

  await logActivity({
    ticketId: draft.ticket,
    actor: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    action: 'AI_DRAFT_REJECTED',
    details: 'Rejected AI draft reply; agent will write a custom response.',
  });

  return draft;
};

/**
 * Manager Bulk AI Triage: runs SupportDesk AI across untriaged open tickets (up to 10 at once)
 */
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
  approveDraftReply,
  rejectDraftReply,
  runBulkAiTriage,
};
