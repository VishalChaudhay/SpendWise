const express = require('express');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.use(authenticateToken, requireAdmin);

router.get('/users', adminController.getUsers);
router.post('/categories', adminController.createDefaultCategory);
router.put('/categories/:id', adminController.updateDefaultCategory);

module.exports = router;
