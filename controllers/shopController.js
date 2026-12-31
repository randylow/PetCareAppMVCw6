const shopModel = require('../models/shopModel');
const Stripe = require('stripe');

function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

function getCart(req) {
  if (!Array.isArray(req.session.shopCart)) return [];
  return req.session.shopCart.filter(item =>
    Number.isInteger(item.productId)
    && item.productId > 0
    && Number.isInteger(item.quantity)
    && item.quantity > 0
  );
}

function loadCart(req, callback) {
  if (!req.session.user) return callback(null, getCart(req));
  shopModel.getCartItems(req.session.user.id, callback);
}

function saveCart(req, cart, callback) {
  if (!req.session.user) {
    req.session.shopCart = cart;
    return callback(null);
  }
  shopModel.replaceCartItems(req.session.user.id, cart, callback);
}

function renderCart(req, res, cart, unavailableIds) {
  if (!cart.length) {
    return res.render('shopCart', {
      items: [],
      total: 0,
      unavailableIds: [],
      messages: req.flash('success'),
      errors: req.flash('error'),
      session: req.session
    });
  }

  const productIds = cart.map(item => item.productId);
  shopModel.getProductsByIds(productIds, (error, products) => {
    if (error) {
      console.error('Error loading shop cart:', error);
      return res.status(500).send('Unable to load shopping cart.');
    }

    const itemsById = new Map(products.map(product => [Number(product.id), product]));
    const items = cart.map(cartItem => {
      const product = itemsById.get(cartItem.productId);
      return product ? {
        ...product,
        quantity: cartItem.quantity,
        subtotal: Number(product.price) * cartItem.quantity
      } : null;
    }).filter(Boolean);
    const missingIds = cart
      .filter(item => !itemsById.has(item.productId))
      .map(item => item.productId);
    const total = items.reduce((sum, item) => sum + item.subtotal, 0);

    return res.render('shopCart', {
      items,
      total,
      unavailableIds: unavailableIds || missingIds,
      messages: req.flash('success'),
      errors: req.flash('error'),
      session: req.session
    });
  });
}

function listShop(req, res) {
  const requestedCategoryId = req.query.categoryId;
  const categoryId = requestedCategoryId ? Number(requestedCategoryId) : null;
  if (requestedCategoryId && (!Number.isInteger(categoryId) || categoryId < 1)) {
    return res.status(400).send('Invalid shop category.');
  }

  shopModel.getActiveCategories((categoryError, categories) => {
    if (categoryError) {
      console.error('Error loading shop categories:', categoryError);
      return res.status(500).send('Unable to load the shop.');
    }

    if (categoryId && !categories.some(category => Number(category.id) === categoryId)) {
      return res.status(404).send('Shop category not found.');
    }

    shopModel.getActiveProducts(categoryId, (productError, products) => {
      if (productError) {
        console.error('Error loading shop products:', productError);
        return res.status(500).send('Unable to load the shop.');
      }

      return res.render('shop', {
        categories,
        products,
        selectedCategoryId: categoryId ? String(categoryId) : '',
        messages: req.flash('success'),
        errors: req.flash('error'),
        session: req.session
      });
    });
  });
}

function addToCart(req, res) {
  const productId = Number(req.body.productId);
  const quantity = req.body.quantity === undefined ? 1 : Number(req.body.quantity);
  if (
    !Number.isInteger(productId) || productId < 1
    || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647
  ) {
    req.flash('error', 'Choose a valid item quantity.');
    return res.redirect('/shop');
  }

  shopModel.getActiveProductById(productId, (error, product) => {
    if (error) {
      console.error('Error checking shop item before adding to cart:', error);
      return res.status(500).send('Unable to add item to cart.');
    }
    if (!product) {
      req.flash('error', 'That item is no longer available.');
      return res.redirect('/shop');
    }

    loadCart(req, (cartError, cart) => {
      if (cartError) {
        console.error('Error loading saved shop cart:', cartError);
        return res.status(500).send('Unable to add item to cart.');
      }

      const existingItem = cart.find(item => item.productId === productId);
      if (existingItem) {
        const updatedQuantity = existingItem.quantity + quantity;
        if (!Number.isSafeInteger(updatedQuantity) || updatedQuantity > 2147483647) {
          req.flash('error', 'That quantity is too large.');
          return res.redirect('/shop');
        }
        existingItem.quantity = updatedQuantity;
      } else {
        cart.push({ productId, quantity });
      }

      saveCart(req, cart, saveError => {
        if (saveError) {
          console.error('Error saving shop cart:', saveError);
          return res.status(500).send('Unable to add item to cart.');
        }
        req.flash('success', `${product.name} added to your cart.`);
        return res.redirect('/shop');
      });
    });
  });
}

function showCart(req, res) {
  loadCart(req, (error, cart) => {
    if (error) {
      console.error('Error loading shop cart:', error);
      return res.status(500).send('Unable to load shopping cart.');
    }
    return renderCart(req, res, cart);
  });
}

function updateCartItem(req, res) {
  const productId = Number(req.params.productId);
  const quantity = Number(req.body.quantity);
  if (
    !Number.isInteger(productId) || productId < 1
    || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647
  ) {
    req.flash('error', 'Choose a valid item quantity.');
    return res.redirect('/shop/cart');
  }

  loadCart(req, (cartError, cart) => {
    if (cartError) {
      console.error('Error loading shop cart before update:', cartError);
      return res.status(500).send('Unable to update shopping cart.');
    }

    const itemIndex = cart.findIndex(item => item.productId === productId);
    if (itemIndex === -1) return res.redirect('/shop/cart');

    if (quantity === 0) {
      cart.splice(itemIndex, 1);
      return saveCart(req, cart, saveError => {
        if (saveError) {
          console.error('Error saving shop cart after removal:', saveError);
          return res.status(500).send('Unable to update shopping cart.');
        }
        req.flash('success', 'Item removed from your cart.');
        return res.redirect('/shop/cart');
      });
    }

    shopModel.getActiveProductById(productId, (error, product) => {
      if (error) {
        console.error('Error checking shop item before cart update:', error);
        return res.status(500).send('Unable to update shopping cart.');
      }
      if (!product) {
        req.flash('error', 'That item is no longer available. Remove it from your cart to continue.');
        return res.redirect('/shop/cart');
      }

      cart[itemIndex].quantity = quantity;
      saveCart(req, cart, saveError => {
        if (saveError) {
          console.error('Error saving updated shop cart:', saveError);
          return res.status(500).send('Unable to update shopping cart.');
        }
        req.flash('success', 'Shopping cart updated.');
        return res.redirect('/shop/cart');
      });
    });
  });
}

function createCheckout(req, res) {
  if (!req.session.user) {
    return res.redirect('/login?returnTo=%2Fshop%2Fcart');
  }

  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(503).send('Payments are unavailable. Configure STRIPE_SECRET_KEY first.');
  }

  const userId = req.session.user.id;
  loadCart(req, (cartError, cart) => {
    if (cartError) {
      console.error('Error loading shop cart for checkout:', cartError);
      return res.status(500).send('Unable to start checkout.');
    }
    if (!cart.length) {
      req.flash('error', 'Your cart is empty.');
      return res.redirect('/shop/cart');
    }

    shopModel.createPendingOrder(userId, cart, (orderError, order) => {
      if (orderError) {
        console.error('Error creating shop order:', orderError);
        return res.status(500).send('Unable to start checkout.');
      }
      if (!order) {
        req.flash('error', 'One or more items in your cart are no longer available.');
        return res.redirect('/shop/cart');
      }

      const appBaseUrl = (process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`)
        .replace(/\/+$/, '');
      stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: order.items.map(item => ({
          price_data: {
            currency: 'sgd',
            product_data: { name: item.name },
            unit_amount: Math.round(item.price * 100)
          },
          quantity: item.quantity
        })),
        metadata: {
          orderId: String(order.orderId),
          ownerId: String(userId)
        },
        success_url: `${appBaseUrl}/shop/checkout/success/${order.orderId}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appBaseUrl}/shop/checkout/cancel`
      }).then(checkoutSession => {
        if (!checkoutSession.url) {
          return res.status(502).send('Stripe did not provide a checkout URL.');
        }

        shopModel.setCheckoutSession(order.orderId, userId, checkoutSession.id, error => {
          if (error) {
            console.error('Error saving Stripe session for shop order:', error);
            return res.status(500).send('Checkout started, but the order could not be saved.');
          }

          return res.redirect(303, checkoutSession.url);
        });
      }).catch(error => {
        console.error('Stripe shop checkout session creation failed:', error);
        return res.status(502).send('Unable to start checkout. Please try again.');
      });
    });
  });
}

async function checkoutSuccess(req, res) {
  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(503).send('Payments are unavailable. Configure STRIPE_SECRET_KEY first.');
  }

  const orderId = Number(req.params.orderId);
  const sessionId = req.query.session_id;
  if (!Number.isInteger(orderId) || orderId < 1 || typeof sessionId !== 'string') {
    return res.status(400).send('Invalid shop payment confirmation.');
  }

  let checkoutSession;
  try {
    checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (error) {
    console.error('Unable to verify Stripe shop checkout session:', error);
    return res.status(502).send('Unable to verify payment. Please try again.');
  }

  const userId = req.session.user.id;
  if (
    checkoutSession.mode !== 'payment'
    || checkoutSession.status !== 'complete'
    || checkoutSession.payment_status !== 'paid'
    || checkoutSession.metadata?.orderId !== String(orderId)
    || checkoutSession.metadata?.ownerId !== String(userId)
  ) {
    return res.status(400).send('Stripe has not confirmed this shop payment.');
  }

  shopModel.getOrderForPayment(orderId, userId, (orderError, order) => {
    if (orderError) {
      console.error('Error retrieving shop order after payment:', orderError);
      return res.status(500).send('Unable to retrieve shop order.');
    }
    if (!order) return res.status(404).send('Shop order not found.');

    const expectedAmount = Math.round(Number(order.total_amount) * 100);
    if (
      checkoutSession.currency !== 'sgd'
      || checkoutSession.amount_total !== expectedAmount
      || order.stripe_session_id !== checkoutSession.id
    ) {
      return res.status(400).send('Stripe payment details do not match this shop order.');
    }

    shopModel.completeOrder(orderId, userId, checkoutSession.id, (saveError, saved) => {
      if (saveError) {
        console.error('Error saving shop payment result:', saveError);
        return res.status(500).send('Payment was confirmed, but the shop order could not be updated.');
      }
      if (!saved) return res.status(409).send('This shop order is no longer awaiting payment.');

      shopModel.replaceCartItems(userId, [], clearError => {
        if (clearError) {
          console.error('Error clearing saved shop cart after payment:', clearError);
          return res.status(500).send('Payment was confirmed, but the cart could not be cleared.');
        }
        req.session.shopCart = [];
        return res.render('shopOrderResult', {
          order,
          paymentReference: checkoutSession.id,
          session: req.session
        });
      });
    });
  });
}

function cancelCheckout(req, res) {
  req.flash('error', 'Checkout was canceled. Your cart is still available.');
  return res.redirect('/shop/cart');
}

function listOrders(req, res) {
  shopModel.getOrdersByOwner(req.session.user.id, (error, orders) => {
    if (error) {
      console.error('Error loading shop order history:', error);
      return res.status(500).send('Unable to load shop order history.');
    }

    return res.render('shopOrders', {
      orders,
      session: req.session
    });
  });
}

module.exports = {
  listShop,
  addToCart,
  showCart,
  updateCartItem,
  createCheckout,
  checkoutSuccess,
  cancelCheckout,
  listOrders
};
