const express = require('express');
const router = express.Router();
const { isLoggedIn } = require('../middleware/auth');
const paymentController = require('../controllers/paymentController');

router.post('/payments/checkout/:bookingId', isLoggedIn, paymentController.createCheckoutSession);
router.get('/payments/success/:bookingId', isLoggedIn, paymentController.checkoutSuccess);
router.get('/payments/cancel/:bookingId', isLoggedIn, paymentController.cancelCheckout);

module.exports = router;