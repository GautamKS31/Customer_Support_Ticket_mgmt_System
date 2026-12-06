const { Message } = require('../../models/Message.model');
const { logActivity } = require('../../services/activity.service');

/**
 * AI Agent Tool 3: create_draft_reply
 * Saves the AI-generated draft in MongoDB with approvalStatus = 'pending'
 * so a human Support Employee MUST review/edit/approve before the customer sees it.
 */
const createDraftReplyTool = async ({ ticket, draftBody, provider }) => {
  // Mark any older unapproved AI drafts on this ticket as rejected so there's one active pending draft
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
    actorName: 'SupportDesk AI Agent',
    actorRole: 'ai_agent',
    action: 'AI_DRAFT_CREATED',
    details: 'Generated KB-grounded reply draft and sent to support staff for approval.',
  });

  return {
    toolName: 'create_draft_reply',
    draftMessage,
    summary: 'Draft reply saved with status "pending_approval" for support employee review.',
  };
};

module.exports = { createDraftReplyTool };
