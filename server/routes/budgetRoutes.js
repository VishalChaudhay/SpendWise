const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const budgetController = require('../controllers/budgetController');

const router = express.Router();

router.use(authenticateToken);

router.get('/', budgetController.getBudgets);
router.put('/', budgetController.upsertBudget);

module.exports = router;
