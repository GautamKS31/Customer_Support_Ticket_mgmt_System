const kbService = require('../../services/kb.service');

/**
 * Agent 4 (RAG Tool): Vector Knowledge Base Retrieval Agent
 * Queries MongoDB `knowledgearticles` using the ticket's stored vector embedding
 * for Hybrid Vector Cosine (60%) + Tag/Category (40%) retrieval.
 */
const searchKnowledgeBaseTool = async (ticket) => {
  const articles = await kbService.searchRelevantArticles(
    `${ticket.subject} ${ticket.description}`,
    ticket.category,
    3,
    ticket.embedding
  );

  const embeddingProvider =
    articles[0]?.embeddingProvider ||
    ticket.embeddingProvider ||
    'local-semantic-128d';

  return {
    toolName: 'rag_search_kb',
    embeddingProvider,
    count: articles.length,
    articles: articles.map((a) => ({
      articleId: a._id,
      articleCode: a.articleCode,
      title: a.title,
      category: a.category,
      summary: a.summary,
      resolutionSteps: a.resolutionSteps || [],
      relevanceScore: a.relevanceScore,
      vectorScore: a.vectorScore || 0,
    })),
    summary: articles.length
      ? `Vector-retrieved ${articles.length} KB article(s) [${embeddingProvider}]: ${articles
          .map((a) => `${a.articleCode} (${a.relevanceScore}% / Vec ${a.vectorScore}%)`)
          .join(', ')}.`
      : `Vector-searched Knowledge Base [${embeddingProvider}]. No high-confidence article matched.`,
  };
};

module.exports = { searchKnowledgeBaseTool };
