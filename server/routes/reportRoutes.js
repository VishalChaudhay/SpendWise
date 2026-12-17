const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const reportController = require('../controllers/reportController');

const router = express.Router();

router.use(authenticateToken);

router.get('/summary', reportController.getSummary);
router.get('/export', reportController.exportCsv);

module.exports = router;
