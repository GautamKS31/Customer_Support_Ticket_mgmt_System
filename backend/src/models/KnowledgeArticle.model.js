const mongoose = require('mongoose');

const knowledgeArticleSchema = new mongoose.Schema(
  {
    articleCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Article title is required'],
      trim: true,
      maxlength: [180, 'Title cannot exceed 180 characters'],
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'Login & Access',
    },
    tags: {
      type: [String],
      default: [],
    },
    summary: {
      type: String,
      required: [true, 'Article summary is required'],
      trim: true,
    },
    content: {
      type: String,
      required: [true, 'Article content is required'],
      trim: true,
    },
    resolutionSteps: {
      type: [String],
      default: [],
    },
    helpfulCount: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: String,
      default: 'Support Operations',
    },
    // Vector embedding stored directly inside MongoDB Atlas for RAG knowledge search
    embedding: {
      type: [Number],
      default: [],
    },
    embeddingProvider: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

knowledgeArticleSchema.index({ title: 'text', summary: 'text', content: 'text', tags: 'text' });

const KnowledgeArticle = mongoose.model('KnowledgeArticle', knowledgeArticleSchema);

module.exports = { KnowledgeArticle };
