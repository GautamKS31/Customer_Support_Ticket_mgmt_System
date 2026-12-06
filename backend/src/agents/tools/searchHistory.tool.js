const { Ticket } = require('../../models/Ticket.model');
const { rankSimilarTickets } = require('../../services/ticket.service');
const { generateEmbedding, cosineSimilarity } = require('../../utils/embedding');
const { isGeminiConfigured } = require('../../utils/geminiClient');

/**
 * Agent 3 (RAG Tool): Vector + Lexical Ticket History Duplicate Agent
 * - Loads or generates vector embedding for the incoming ticket
 * - Auto-upgrades older local-semantic-128d vectors when GEMINI_API_KEY is added
 * - Compares against customer's past MongoDB `tickets` using:
 *     55% Vector Cosine Similarity (semantic meaning)
 *   + 45% Jira TF-IDF + Bigram Fuzzy Subject Score (exact/typo matching)
 */
const searchTicketHistoryTool = async (ticket) => {
  const ticketText = `${ticket.subject} ${ticket.category} ${ticket.description}`;

  // Ensure incoming ticket has an up-to-date vector embedding in MongoDB
  let incomingVec = ticket.embedding;
  let embeddingProvider = ticket.embeddingProvider;
  const needsUpgrade =
    isGeminiConfigured() &&
    (!embeddingProvider || embeddingProvider === 'local-semantic-128d');

  if (!Array.isArray(incomingVec) || incomingVec.length === 0 || needsUpgrade) {
    const gen = await generateEmbedding(ticketText);
    incomingVec = gen.embedding;
    embeddingProvider = gen.provider;
    ticket.embedding = incomingVec;
    ticket.embeddingProvider = embeddingProvider;
    await ticket.save();
  }

  const pastTickets = await Ticket.find({
    customer: ticket.customer,
    _id: { $ne: ticket._id },
  })
    .sort({ createdAt: -1 })
    .limit(20);

  if (!pastTickets.length) {
    return {
      toolName: 'rag_search_history',
      embeddingProvider,
      totalPastTickets: 0,
      isLikelyDuplicate: false,
      topMatch: null,
      summary: `Vector-searched 0 past tickets (${embeddingProvider}). Unique first request.`,
    };
  }

  // Lexical/Fuzzy ranking map from Jira similarity engine
  const pastPlain = pastTickets.map((p) => p.toObject());
  const lexicalMatches = rankSimilarTickets(
    pastPlain,
    ticket.subject,
    ticket.description,
    ticket.category
  );
  const lexicalMap = new Map(
    lexicalMatches.map((m) => [m.ticket._id.toString(), m])
  );

  let bestMatch = null;
  let bestHybrid = 0;

  for (const prevDoc of pastTickets) {
    let prevVec = prevDoc.embedding;
    if (!Array.isArray(prevVec) || prevVec.length !== incomingVec.length) {
      const gen = await generateEmbedding(
        `${prevDoc.subject} ${prevDoc.category} ${prevDoc.description}`
      );
      prevVec = gen.embedding;
      prevDoc.embedding = prevVec;
      prevDoc.embeddingProvider = gen.provider;
      await prevDoc.save();
    }

    const vectorScore = Math.round(cosineSimilarity(incomingVec, prevVec) * 100);
    const lexEntry = lexicalMap.get(prevDoc._id.toString());
    const lexicalScore = lexEntry ? lexEntry.score : 0;

    // Hybrid RAG Duplicate Score: 55% Vector Semantic + 45% Lexical/Fuzzy
    const hybridScore = Math.min(
      99,
      Math.round(vectorScore * 0.55 + lexicalScore * 0.45)
    );

    const isMatch =
      hybridScore >= 42 || vectorScore >= 62 || lexicalScore >= 50;

    if (isMatch && hybridScore > bestHybrid) {
      bestHybrid = hybridScore;
      bestMatch = {
        ticketId: prevDoc._id,
        ticketNumber: prevDoc.ticketNumber,
        subject: prevDoc.subject,
        status: prevDoc.status,
        score: hybridScore,
        vectorScore,
        lexicalScore,
        sharedWords: lexEntry?.sharedWords || [],
        createdAt: prevDoc.createdAt,
      };
    }
  }

  return {
    toolName: 'rag_search_history',
    embeddingProvider,
    totalPastTickets: pastTickets.length,
    isLikelyDuplicate: Boolean(bestMatch),
    topMatch: bestMatch,
    summary: bestMatch
      ? `Vector-searched ${pastTickets.length} past ticket(s) [${embeddingProvider}]. Likely duplicate of ${bestMatch.ticketNumber} (Hybrid ${bestMatch.score}% | Vector ${bestMatch.vectorScore}% | Lexical ${bestMatch.lexicalScore}%).`
      : `Vector-searched ${pastTickets.length} past ticket(s) [${embeddingProvider}]. No semantic duplicate found.`,
  };
};

module.exports = { searchTicketHistoryTool };
