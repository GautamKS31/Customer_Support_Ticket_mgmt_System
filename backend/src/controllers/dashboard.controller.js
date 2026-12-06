const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const { Ticket } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { KnowledgeArticle } = require('../models/KnowledgeArticle.model');
const { enrichTicketMetrics } = require('../services/ticket.service');

const getDashboardStats = asyncHandler(async (req, res) => {
  const [rawTickets, pendingDraftCount, kbCount] = await Promise.all([
    Ticket.find({})
      .populate('duplicateOf', 'ticketNumber subject')
      .populate('assignedTo', 'fullName username')
      .sort({ priorityLevel: 1, slaDueAt: 1 })
      .lean(),
    Message.countDocuments({ isAiDraft: true, approvalStatus: 'pending' }),
    KnowledgeArticle.countDocuments(),
  ]);

  const tickets = rawTickets.map(enrichTicketMetrics);
  const activeTickets = tickets.filter(
    (t) => t.status !== 'resolved' && t.status !== 'closed'
  );

  const urgentQueue = activeTickets
    .filter(
      (t) =>
        t.priorityLevel === 1 ||
        t.slaStatus === 'breached' ||
        t.slaStatus === 'at_risk'
    )
    .slice(0, 6);

  const duplicateTickets = tickets
    .filter((t) => t.isPossibleDuplicate)
    .slice(0, 6);

  const categoryCountsMap = {};
  for (const t of tickets) {
    const cat = t.category || 'Other';
    categoryCountsMap[cat] = (categoryCountsMap[cat] || 0) + 1;
  }

  const categoryBreakdown = Object.entries(categoryCountsMap)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const kpis = {
    totalTickets: tickets.length,
    openActive: activeTickets.length,
    urgentOpen: activeTickets.filter((t) => t.priorityLevel === 1).length,
    slaBreached: activeTickets.filter((t) => t.slaStatus === 'breached').length,
    slaAtRisk: activeTickets.filter((t) => t.slaStatus === 'at_risk').length,
    duplicatesDetected: tickets.filter((t) => t.isPossibleDuplicate).length,
    duplicatesMerged: tickets.filter((t) => t.resolution === 'duplicate').length,
    autoEscalatedCount: tickets.filter((t) => t.autoEscalated).length,
    aiTriagedCount: tickets.filter((t) => Boolean(t.aiTriage?.ranAt)).length,
    pendingAiApprovals: pendingDraftCount,
    resolvedClosed: tickets.filter(
      (t) => t.status === 'resolved' || t.status === 'closed'
    ).length,
    knowledgeArticles: kbCount,
    duplicateRatePct: tickets.length
      ? Math.round(
          (tickets.filter((t) => t.isPossibleDuplicate).length / tickets.length) *
            100
        )
      : 0,
  };

  res.status(200).json(
    new ApiResponse(
      200,
      {
        kpis,
        urgentQueue,
        duplicateTickets,
        categoryBreakdown,
      },
      'Dashboard analytics retrieved'
    )
  );
});

module.exports = { getDashboardStats };
