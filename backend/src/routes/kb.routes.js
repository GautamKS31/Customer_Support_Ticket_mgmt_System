const express = require('express');
const kbController = require('../controllers/kb.controller');
const { protect } = require('../middlewares/auth.middleware');
const { authorizeRoles } = require('../middlewares/role.middleware');

const router = express.Router();

router.use(protect);

router.get('/', kbController.listArticles);
router.post(
  '/',
  authorizeRoles('support_agent', 'manager'),
  kbController.createArticle
);

module.exports = router;
