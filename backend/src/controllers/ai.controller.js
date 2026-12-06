const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const supportAgent = require('../agents/supportAgent');

const triageTicket = asyncHandler(async (req, res) => {
  const result = await supportAgent.runSupportAgentOnTicket(
    req.params.id,
    req.user
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result,
        'AI Support Agent finished triage and created a draft reply for your approval.'
      )
    );
});

const approveDraft = asyncHandler(async (req, res) => {
  const message = await supportAgent.approveDraftReply(
    req.params.messageId,
    req.body?.body,
    req.user
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { message },
        'AI draft approved and delivered to customer.'
      )
    );
});

const rejectDraft = asyncHandler(async (req, res) => {
  const message = await supportAgent.rejectDraftReply(
    req.params.messageId,
    req.user
  );
  res
    .status(200)
    .json(new ApiResponse(200, { message }, 'AI draft rejected.'));
});

const bulkTriageQueue = asyncHandler(async (req, res) => {
  const result = await supportAgent.runBulkAiTriage(req.user);
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result,
        result.processedCount > 0
          ? `AI Agent triaged ${result.processedCount} open ticket(s) and queued drafts for approval.`
          : 'All open tickets have already been triaged by AI.'
      )
    );
});

const getContext = asyncHandler(async (req, res) => {
  const context = await supportAgent.getTicketAgentContext(req.params.id);
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { agentContext: context },
        'Persisted global agent context retrieved'
      )
    );
});

module.exports = {
  triageTicket,
  getContext,
  approveDraft,
  rejectDraft,
  bulkTriageQueue,
};
