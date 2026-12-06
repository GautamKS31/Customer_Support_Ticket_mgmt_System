const kbService = require('../../services/kb.service');

/**
 * AI Agent Tool 2: search_knowledge_base
 * Searches MongoDB KnowledgeArticle records relevant to the incoming ticket.
 */
const searchKnowledgeBaseTool = async (ticket) => {
  const articles = await kbService.searchRelevantArticles(
    `${ticket.subject} ${ticket.description}`,
    ticket.category,
    3
  );

  return {
    toolName: 'search_knowledge_base',
    count: articles.length,
    articles: articles.map((a) => ({
      articleId: a._id,
      articleCode: a.articleCode,
      title: a.title,
      category: a.category,
      summary: a.summary,
      resolutionSteps: a.resolutionSteps || [],
      relevanceScore: a.relevanceScore,
    })),
    summary: articles.length
      ? `Found ${articles.length} relevant help article(s): ${articles
          .map((a) => `${a.articleCode} (${a.title})`)
          .join(', ')}.`
      : 'No exact Knowledge Base match found; general troubleshooting guidance prepared.',
  };
};

module.exports = { searchKnowledgeBaseTool };
