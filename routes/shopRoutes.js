const express = require('express');
const router = express.Router();
const { isLoggedIn } = require('../middleware/auth');
const shopController = require('../controllers/shopController');

router.get('/shop', shopController.listShop);
router.post('/shop/cart/items', shopController.addToCart);
router.get('/shop/cart', shopController.showCart);
router.post('/shop/cart/items/:productId', shopController.updateCartItem);
router.post('/shop/checkout', shopController.createCheckout);
router.get('/shop/checkout/success/:orderId', isLoggedIn, shopController.checkoutSuccess);
router.get('/shop/checkout/cancel', isLoggedIn, shopController.cancelCheckout);
router.get('/shop/orders', isLoggedIn, shopController.listOrders);

module.exports = router;
