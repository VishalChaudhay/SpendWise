const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const txnController = require('../controllers/txnController');

const router = express.Router();

router.use(authenticateToken);

router.get('/', txnController.getTransactions);
router.post('/', txnController.createTransaction);
router.put('/:id', txnController.updateTransaction);
router.delete('/:id', txnController.deleteTransaction);

module.exports = router;
