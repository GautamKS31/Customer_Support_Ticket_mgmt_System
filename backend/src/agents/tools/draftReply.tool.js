const { Message } = require('../../models/Message.model');
const { logActivity } = require('../../services/activity.service');

/**
 * Agent 5: Drafting & Deterministic Verification Agent (Judge–Verify Gate)
 * 1. Verifies the generated reply against strict grounding & safety rules
 * 2. Persists the draft to MongoDB with `approvalStatus = 'pending'`
 *    so a human Support Employee MUST approve before delivery.
 */
const verifyDraftDeterministically = ({
  ticket,
  draftBody,
  historyResult,
  kbResult,
}) => {
  const checks = [];

  const mentionsTicket = draftBody.includes(ticket.ticketNumber);
  checks.push({
    check: 'Ticket Reference Check',
    passed: mentionsTicket,
    detail: mentionsTicket
      ? `References ${ticket.ticketNumber}`
      : `Missing ticket number ${ticket.ticketNumber}`,
  });

  const topArticle = kbResult.articles?.[0];
  const kbGrounded = topArticle
    ? draftBody.includes(topArticle.articleCode) ||
      draftBody.toLowerCase().includes(topArticle.title.toLowerCase().slice(0, 15))
    : true;
  checks.push({
    check: 'RAG Knowledge Grounding',
    passed: kbGrounded,
    detail: topArticle
      ? kbGrounded
        ? `Grounded in ${topArticle.articleCode}`
        : `Did not cite ${topArticle.articleCode}`
      : 'No KB article required for grounding',
  });

  const dupReferenced = historyResult.isLikelyDuplicate && historyResult.topMatch
    ? draftBody.includes(historyResult.topMatch.ticketNumber)
    : true;
  checks.push({
    check: 'Duplicate History Transparency',
    passed: dupReferenced,
    detail:
      historyResult.isLikelyDuplicate && historyResult.topMatch
        ? dupReferenced
          ? `Acknowledges prior ticket ${historyResult.topMatch.ticketNumber}`
          : `Missing reference to ${historyResult.topMatch.ticketNumber}`
        : 'No duplicate to reference',
  });

  const withinLength = draftBody.length >= 60 && draftBody.length <= 2200;
  checks.push({
    check: 'Human Approval Gate & Length',
    passed: withinLength,
    detail: `Draft length ${draftBody.length} chars; locked to "pending" human approval.`,
  });

  return {
    verificationPassed: checks.every((c) => c.passed),
    checks,
  };
};

const createDraftReplyTool = async ({
  ticket,
  draftBody,
  provider,
  historyResult,
  kbResult,
}) => {
  const verification = verifyDraftDeterministically({
    ticket,
    draftBody,
    historyResult,
    kbResult,
  });

  // Replace any older pending AI draft on this ticket so there is one clean active draft
  await Message.updateMany(
    { ticket: ticket._id, isAiDraft: true, approvalStatus: 'pending' },
    { $set: { approvalStatus: 'rejected' } }
  );

  const draftMessage = await Message.create({
    ticket: ticket._id,
    sender: null,
    senderName: `SupportDesk AI (${provider})`,
    senderRole: 'ai_agent',
    body: draftBody,
    isInternalNote: false,
    isAiDraft: true,
    approvalStatus: 'pending',
  });

  await logActivity({
    ticketId: ticket._id,
    actorName: 'Draft & Verifier Agent',
    actorRole: 'ai_agent',
    action: 'AI_DRAFT_CREATED',
    details: `Draft verified (${verification.checks.filter((c) => c.passed).length}/${
      verification.checks.length
    } checks passed) and queued for human approval.`,
  });

  return {
    toolName: 'draft_and_verify_reply',
    draftMessage,
    verification,
    summary: `Draft verified (${verification.checks.filter((c) => c.passed).length}/${
      verification.checks.length
    } checks passed) and saved as "pending_approval".`,
  };
};

module.exports = { createDraftReplyTool, verifyDraftDeterministically };
