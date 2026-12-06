const { Ticket } = require('../../models/Ticket.model');
const { rankSimilarTickets } = require('../../services/ticket.service');

/**
 * AI Agent Tool 1: search_ticket_history
 * Inspects the customer's historical tickets in MongoDB and runs the Jira-style
 * TF-IDF + Fuzzy Bigram similarity matcher to determine if this is a duplicate.
 */
const searchTicketHistoryTool = async (ticket) => {
  const pastTickets = await Ticket.find({
    customer: ticket.customer,
    _id: { $ne: ticket._id },
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  const matches = rankSimilarTickets(
    pastTickets,
    ticket.subject,
    ticket.description,
    ticket.category
  );

  const topMatch = matches[0] || null;

  return {
    toolName: 'search_ticket_history',
    totalPastTickets: pastTickets.length,
    isLikelyDuplicate: Boolean(topMatch),
    topMatch: topMatch
      ? {
          ticketId: topMatch.ticket._id,
          ticketNumber: topMatch.ticket.ticketNumber,
          subject: topMatch.ticket.subject,
          status: topMatch.ticket.status,
          score: topMatch.score,
          sharedWords: topMatch.sharedWords,
          createdAt: topMatch.ticket.createdAt,
        }
      : null,
    summary: topMatch
      ? `Found ${pastTickets.length} past ticket(s). Likely duplicate of ${topMatch.ticket.ticketNumber} (${topMatch.score}% match on: ${topMatch.sharedWords.join(', ') || 'fuzzy subject'}).`
      : `Checked ${pastTickets.length} past ticket(s). No duplicate match found.`,
  };
};

module.exports = { searchTicketHistoryTool };
