const { KnowledgeArticle } = require('../models/KnowledgeArticle.model');
const { isDbConnected } = require('../config/db');
const { generateEmbedding, cosineSimilarity } = require('../utils/embedding');
const { isGeminiConfigured } = require('../utils/geminiClient');
const ApiError = require('../utils/ApiError');

const DEFAULT_KB_ARTICLES = [
  {
    articleCode: 'KB-101',
    title: 'Troubleshooting Recurring Login & 401 Session Errors',
    category: 'Login & Access',
    tags: [
      'login',
      '401',
      'session',
      'otp',
      'signin',
      'authentication',
      'token',
      'password',
    ],
    summary:
      'Step-by-step fix for customers experiencing repeated 401 unauthorized loops or expired sessions during login.',
    content:
      'Recurring 401 login failures usually happen when stale browser cookies conflict with a refreshed OAuth/JWT session token, or when device clock skew invalidates OTP verification codes.',
    resolutionSteps: [
      'Clear site cookies and local storage for the application domain or test in an Incognito/Private window.',
      'Confirm device date/time is set to Automatic so OTP codes remain synchronized.',
      'Trigger a fresh password reset link and sign out of all older active sessions.',
      'If the error occurs twice in 24 hours, support staff should invalidate cached SSO sessions on the backend.',
    ],
    createdBy: 'Support Operations',
  },
  {
    articleCode: 'KB-102',
    title: 'Account Lockout After Multiple Failed Sign-In Attempts',
    category: 'Login & Access',
    tags: ['locked', 'lockout', 'login', 'password', 'blocked', 'access', 'mfa'],
    summary:
      'How to unlock a customer account locked for security after 5 consecutive failed sign-in attempts.',
    content:
      'To protect accounts from brute-force attacks, accounts automatically lock for 30 minutes after 5 failed password attempts. Support agents can verify identity and issue an immediate unlock.',
    resolutionSteps: [
      'Wait 30 minutes for the automatic cooldown or request an admin unlock.',
      'Use the Forgot Password link to set a new password that was not used previously.',
      'Verify MFA authenticator backup codes are stored safely.',
    ],
    createdBy: 'Security Team',
  },
  {
    articleCode: 'KB-103',
    title: 'Resolving Form Submission & File Upload Errors',
    category: 'Submission Error',
    tags: [
      'submission',
      'submit',
      'form',
      'upload',
      'timeout',
      'error',
      'validation',
    ],
    summary:
      'Fixes for unexpected submission errors, stuck submit buttons, and payload timeout failures.',
    content:
      'Form submission failures commonly stem from oversized attachments (>10MB), expired CSRF/JWT tokens after idle tabs, or missing mandatory fields.',
    resolutionSteps: [
      'Refresh the page to renew your active session token before re-submitting.',
      'Ensure uploaded attachments are under 10MB and in PDF/PNG/JPG format.',
      'Check network connectivity and retry once to avoid creating duplicate records.',
    ],
    createdBy: 'Engineering Support',
  },
  {
    articleCode: 'KB-104',
    title: 'Billing Failures, Duplicate Charges & Invoice Downloads',
    category: 'Billing',
    tags: [
      'billing',
      'payment',
      'invoice',
      'charge',
      'card',
      'refund',
      'subscription',
    ],
    summary:
      'Guide for resolving failed card renewals, pending duplicate authorization holds, and PDF invoice access.',
    content:
      'Failed renewals retry automatically over 72 hours. Temporary duplicate bank lines are typically pre-authorization holds that release within 3–5 business days.',
    resolutionSteps: [
      'Verify card expiry date, international/online transaction limits, and billing ZIP code.',
      'Download itemized receipts directly from Account Settings → Billing History.',
      'Escalate confirmed double-settled charges with transaction ID to Finance Support.',
    ],
    createdBy: 'Billing Operations',
  },
  {
    articleCode: 'KB-105',
    title: 'Diagnosing Application Crashes & Blank Screen Issues',
    category: 'Bug / Crash',
    tags: [
      'crash',
      'blank',
      'freeze',
      'slow',
      'bug',
      '500',
      'error',
      'browser',
    ],
    summary:
      'Rapid triage checklist for 500 server errors, frozen dashboards, and browser extension conflicts.',
    content:
      'Client-side blank screens are often caused by outdated cached assets after a deployment or aggressive ad-blocker browser extensions blocking API requests.',
    resolutionSteps: [
      'Perform a hard refresh (Ctrl + Shift + R) to load the latest web bundle.',
      'Temporarily disable browser extensions or test in a fresh Chrome/Edge profile.',
      'Attach browser console error details and exact timestamp for engineering review.',
    ],
    createdBy: 'Platform Reliability',
  },
];

const buildArticleEmbedText = (article) =>
  `${article.title} ${article.category} ${article.summary} ${article.content} ${(
    article.tags || []
  ).join(' ')} ${(article.resolutionSteps || []).join(' ')}`;

const seedDefaultKnowledgeArticles = async () => {
  if (!isDbConnected()) return;
  try {
    const count = await KnowledgeArticle.countDocuments();
    if (count === 0) {
      const docsWithEmbeddings = [];
      for (const art of DEFAULT_KB_ARTICLES) {
        const { embedding, provider } = await generateEmbedding(
          buildArticleEmbedText(art)
        );
        docsWithEmbeddings.push({
          ...art,
          embedding,
          embeddingProvider: provider,
        });
      }
      await KnowledgeArticle.insertMany(docsWithEmbeddings);
      console.log(
        `Seeded ${docsWithEmbeddings.length} Knowledge Base articles with RAG vector embeddings in MongoDB`
      );
      return;
    }

    // Backfill or upgrade vector embeddings when Gemini API key is configured
    const needsEmbedFilter = isGeminiConfigured()
      ? {
          $or: [
            { embedding: { $exists: false } },
            { embedding: { $size: 0 } },
            { embeddingProvider: 'local-semantic-128d' },
            { embeddingProvider: '' },
          ],
        }
      : {
          $or: [{ embedding: { $exists: false } }, { embedding: { $size: 0 } }],
        };

    const missingEmbeddings = await KnowledgeArticle.find(needsEmbedFilter);

    for (const art of missingEmbeddings) {
      const { embedding, provider } = await generateEmbedding(
        buildArticleEmbedText(art)
      );
      art.embedding = embedding;
      art.embeddingProvider = provider;
      await art.save();
    }

    if (missingEmbeddings.length > 0) {
      console.log(
        `Embedded ${missingEmbeddings.length} Knowledge Base articles using ${missingEmbeddings[0].embeddingProvider}`
      );
    }
  } catch (error) {
    console.warn('Could not seed/embed Knowledge Base articles:', error.message);
  }
};

const listArticles = async (query = {}) => {
  if (!isDbConnected()) {
    throw new ApiError(503, 'Database is not connected.');
  }

  const filter = {};
  if (query.category && query.category !== 'all') {
    filter.category = new RegExp(`^${query.category.trim()}$`, 'i');
  }

  if (query.search && query.search.trim()) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [
      { articleCode: regex },
      { title: regex },
      { summary: regex },
      { content: regex },
      { category: regex },
      { tags: regex },
    ];
  }

  return KnowledgeArticle.find(filter)
    .select('-embedding')
    .sort({ createdAt: -1 })
    .lean();
};

const createArticle = async (payload, user) => {
  if (!isDbConnected()) {
    throw new ApiError(503, 'Database is not connected.');
  }

  const title = (payload.title || '').trim();
  const summary = (payload.summary || '').trim();
  const content = (payload.content || '').trim();
  const category = (payload.category || 'Login & Access').trim();

  if (title.length < 4 || summary.length < 10 || content.length < 15) {
    throw new ApiError(
      400,
      'Please provide a valid title, summary (10+ chars), and detailed content (15+ chars).'
    );
  }

  const count = await KnowledgeArticle.countDocuments();
  let idx = 101 + count;
  let nextCode = `KB-${idx}`;
  while (await KnowledgeArticle.exists({ articleCode: nextCode })) {
    idx += 1;
    nextCode = `KB-${idx}`;
  }

  const tags = Array.isArray(payload.tags)
    ? payload.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : String(payload.tags || '')
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

  const resolutionSteps = Array.isArray(payload.resolutionSteps)
    ? payload.resolutionSteps.map((s) => String(s).trim()).filter(Boolean)
    : String(payload.resolutionSteps || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

  const articleData = {
    articleCode: nextCode,
    title,
    category,
    tags,
    summary,
    content,
    resolutionSteps,
    createdBy: user?.fullName || user?.username || 'Support Staff',
  };

  const { embedding, provider } = await generateEmbedding(
    buildArticleEmbedText(articleData)
  );

  const created = await KnowledgeArticle.create({
    ...articleData,
    embedding,
    embeddingProvider: provider,
  });

  const obj = created.toObject();
  delete obj.embedding;
  return obj;
};

/**
 * Hybrid Vector RAG Search over MongoDB `knowledgearticles`:
 * 60% Vector Cosine Similarity + 40% Lexical/Category/Tag Match
 */
const searchRelevantArticles = async (
  textQuery = '',
  category = '',
  limit = 3,
  precomputedEmbedding = null
) => {
  if (!isDbConnected()) return [];

  const articles = await KnowledgeArticle.find({}).lean();
  if (!articles.length) return [];

  let queryVec = precomputedEmbedding;
  let embeddingProvider = 'precomputed';
  if (!Array.isArray(queryVec) || queryVec.length === 0) {
    const generated = await generateEmbedding(`${textQuery} ${category}`);
    queryVec = generated.embedding;
    embeddingProvider = generated.provider;
  }

  const words = textQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const uniqueWords = [...new Set(words)];

  const scored = [];
  for (const article of articles) {
    let artVec = article.embedding;
    if (!Array.isArray(artVec) || artVec.length !== queryVec.length) {
      const gen = await generateEmbedding(buildArticleEmbedText(article));
      artVec = gen.embedding;
    }

    const vecSim = cosineSimilarity(queryVec, artVec);
    const vectorScorePct = Math.round(vecSim * 100);

    const haystack = `${article.title} ${article.summary} ${article.content} ${(
      article.tags || []
    ).join(' ')}`.toLowerCase();

    let lexicalPoints = 0;
    for (const w of uniqueWords) {
      if ((article.tags || []).includes(w)) {
        lexicalPoints += 24;
      } else if (article.title.toLowerCase().includes(w)) {
        lexicalPoints += 18;
      } else if (haystack.includes(w)) {
        lexicalPoints += 10;
      }
    }

    if (
      category &&
      article.category.toLowerCase() === category.toLowerCase()
    ) {
      lexicalPoints += 20;
    }

    const lexicalPct = Math.min(100, lexicalPoints);
    const hybridScore = Math.min(
      99,
      Math.round(vectorScorePct * 0.6 + lexicalPct * 0.4)
    );

    const { embedding, ...cleanArticle } = article;
    scored.push({
      ...cleanArticle,
      relevanceScore: hybridScore,
      vectorScore: vectorScorePct,
      embeddingProvider: article.embeddingProvider || embeddingProvider,
    });
  }

  return scored
    .filter((a) => a.relevanceScore >= 24 || a.vectorScore >= 32)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, limit);
};

module.exports = {
  seedDefaultKnowledgeArticles,
  listArticles,
  createArticle,
  searchRelevantArticles,
};
