const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const kbService = require('../services/kb.service');

const listArticles = asyncHandler(async (req, res) => {
  const articles = await kbService.listArticles(req.query);
  res
    .status(200)
    .json(
      new ApiResponse(200, { articles }, 'Knowledge base articles retrieved')
    );
});

const createArticle = asyncHandler(async (req, res) => {
  const article = await kbService.createArticle(req.body, req.user);
  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { article },
        `Help article ${article.articleCode} published`
      )
    );
});

module.exports = {
  listArticles,
  createArticle,
};
