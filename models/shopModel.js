const connection = require('../config/db');

function getActiveCategories(callback) {
  const sql = `
    SELECT id, name, description
    FROM shop_categories
    WHERE is_active = 1
    ORDER BY name, id
  `;
  connection.query(sql, callback);
}

function getActiveProducts(categoryId, callback) {
  const categoryFilter = categoryId ? 'AND p.category_id = ?' : '';
  const params = categoryId ? [categoryId] : [];
  const sql = `
    SELECT
      p.id,
      p.category_id,
      c.name AS category_name,
      p.name,
      p.description,
      p.price,
      p.image
    FROM shop_products AS p
    JOIN shop_categories AS c ON c.id = p.category_id
    WHERE p.is_active = 1 AND c.is_active = 1 ${categoryFilter}
    ORDER BY c.name, p.name, p.id
  `;
  connection.query(sql, params, callback);
}

function getActiveProductById(productId, callback) {
  const sql = `
    SELECT p.id, p.name, p.price
    FROM shop_products AS p
    JOIN shop_categories AS c ON c.id = p.category_id
    WHERE p.id = ? AND p.is_active = 1 AND c.is_active = 1
  `;
  connection.query(sql, [productId], (error, rows) => {
    if (error) return callback(error);
    return callback(null, rows[0] || null);
  });
}

function getProductsByIds(productIds, callback) {
  if (!productIds.length) return callback(null, []);

  const placeholders = productIds.map(() => '?').join(', ');
  const sql = `
    SELECT p.id, p.name, p.description, p.price, p.image, c.name AS category_name
    FROM shop_products AS p
    JOIN shop_categories AS c ON c.id = p.category_id
    WHERE p.is_active = 1 AND c.is_active = 1 AND p.id IN (${placeholders})
    ORDER BY c.name, p.name, p.id
  `;
  connection.query(sql, productIds, callback);
}

function getCartItems(userId, callback) {
  const sql = `
    SELECT product_id AS productId, quantity
    FROM shop_cart_items
    WHERE user_id = ?
    ORDER BY product_id
  `;
  connection.query(sql, [userId], (error, items) => {
    if (error) return callback(error);
    return callback(null, items.map(item => ({
      productId: Number(item.productId),
      quantity: Number(item.quantity)
    })));
  });
}

function persistCartItems(userId, cartItems, merge, callback) {
  connection.getConnection((connectionError, dbConnection) => {
    if (connectionError) return callback(connectionError);

    dbConnection.beginTransaction(transactionError => {
      if (transactionError) {
        dbConnection.release();
        return callback(transactionError);
      }

      const rollback = error => {
        dbConnection.rollback(() => {
          dbConnection.release();
          callback(error);
        });
      };

      dbConnection.query(
        'SELECT id FROM users WHERE id = ? FOR UPDATE',
        [userId],
        (userError, users) => {
          if (userError) return rollback(userError);
          if (!users.length) return rollback(new Error('Shop cart owner was not found.'));

          const saveItems = items => {
            dbConnection.query(
              'DELETE FROM shop_cart_items WHERE user_id = ?',
              [userId],
              deleteError => {
                if (deleteError) return rollback(deleteError);
                if (!items.length) {
                  return dbConnection.commit(commitError => {
                    if (commitError) return rollback(commitError);
                    dbConnection.release();
                    return callback(null);
                  });
                }

                const values = items.map(item => [userId, item.productId, item.quantity]);
                dbConnection.query(
                  'INSERT INTO shop_cart_items (user_id, product_id, quantity) VALUES ?',
                  [values],
                  insertError => {
                    if (insertError) return rollback(insertError);
                    dbConnection.commit(commitError => {
                      if (commitError) return rollback(commitError);
                      dbConnection.release();
                      return callback(null);
                    });
                  }
                );
              }
            );
          };

          if (!merge) return saveItems(cartItems);

          dbConnection.query(
            'SELECT product_id AS productId, quantity FROM shop_cart_items WHERE user_id = ? FOR UPDATE',
            [userId],
            (cartError, savedItems) => {
              if (cartError) return rollback(cartError);

              const combined = new Map(savedItems.map(item => [
                Number(item.productId),
                Number(item.quantity)
              ]));
              for (const item of cartItems) {
                const quantity = (combined.get(item.productId) || 0) + item.quantity;
                if (!Number.isSafeInteger(quantity) || quantity > 2147483647) {
                  return rollback(new Error('Combined shop cart quantity is too large.'));
                }
                combined.set(item.productId, quantity);
              }

              return saveItems(Array.from(combined, ([productId, quantity]) => ({
                productId,
                quantity
              })));
            }
          );
        }
      );
    });
  });
}

function mergeCartItems(userId, cartItems, callback) {
  const validItems = cartItems.filter(item =>
    Number.isInteger(item.productId)
    && item.productId > 0
    && Number.isInteger(item.quantity)
    && item.quantity > 0
    && item.quantity <= 2147483647
  );
  if (!validItems.length) return callback(null);
  return persistCartItems(userId, validItems, true, callback);
}

function replaceCartItems(userId, cartItems, callback) {
  const validItems = cartItems.filter(item =>
    Number.isInteger(item.productId)
    && item.productId > 0
    && Number.isInteger(item.quantity)
    && item.quantity > 0
    && item.quantity <= 2147483647
  );
  return persistCartItems(userId, validItems, false, callback);
}

function createPendingOrder(userId, cartItems, callback) {
  if (!cartItems.length) return callback(null, null);

  const productIds = cartItems.map(item => item.productId);
  const placeholders = productIds.map(() => '?').join(', ');

  connection.getConnection((connectionError, dbConnection) => {
    if (connectionError) return callback(connectionError);

    dbConnection.beginTransaction(transactionError => {
      if (transactionError) {
        dbConnection.release();
        return callback(transactionError);
      }

      const rollback = (error, result) => {
        dbConnection.rollback(() => {
          dbConnection.release();
          callback(error, result);
        });
      };

      const productSql = `
        SELECT p.id, p.name, p.price
        FROM shop_products AS p
        JOIN shop_categories AS c ON c.id = p.category_id
        WHERE p.is_active = 1 AND c.is_active = 1 AND p.id IN (${placeholders})
        ORDER BY p.id
        FOR UPDATE
      `;

      dbConnection.query(productSql, productIds, (productError, products) => {
        if (productError) return rollback(productError);
        if (products.length !== cartItems.length) return rollback(null, null);

        const quantities = new Map(cartItems.map(item => [item.productId, item.quantity]));
        const items = products.map(product => ({
          productId: product.id,
          name: product.name,
          price: Number(product.price),
          quantity: quantities.get(Number(product.id))
        }));
        const totalCents = items.reduce((total, item) => {
          return total + Math.round(item.price * 100) * item.quantity;
        }, 0);

        if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
          return rollback(new Error('Shop order total is invalid.'));
        }

        const totalAmount = (totalCents / 100).toFixed(2);
        dbConnection.query(
          "INSERT INTO shop_orders (user_id, total_amount, status) VALUES (?, ?, 'pending')",
          [userId, totalAmount],
          (orderError, orderResult) => {
            if (orderError) return rollback(orderError);

            const orderId = orderResult.insertId;
            const orderItems = items.map(item => [
              orderId,
              item.productId,
              item.name,
              item.price.toFixed(2),
              item.quantity
            ]);

            dbConnection.query(
              `INSERT INTO shop_order_items (order_id, product_id, product_name, unit_price, quantity) VALUES ?`,
              [orderItems],
              itemError => {
                if (itemError) return rollback(itemError);

                dbConnection.commit(commitError => {
                  if (commitError) return rollback(commitError);

                  dbConnection.release();
                  return callback(null, { orderId, totalAmount: Number(totalAmount), items });
                });
              }
            );
          }
        );
      });
    });
  });
}

function setCheckoutSession(orderId, userId, stripeSessionId, callback) {
  const sql = `
    UPDATE shop_orders
    SET stripe_session_id = ?
    WHERE id = ? AND user_id = ? AND status = 'pending'
  `;
  connection.query(sql, [stripeSessionId, orderId, userId], callback);
}

function getOrderForPayment(orderId, userId, callback) {
  const orderSql = `
    SELECT id, total_amount, status, stripe_session_id
    FROM shop_orders
    WHERE id = ? AND user_id = ?
  `;
  connection.query(orderSql, [orderId, userId], (orderError, orders) => {
    if (orderError) return callback(orderError);
    if (!orders.length) return callback(null, null);

    const order = orders[0];
    const itemsSql = `
      SELECT product_name, unit_price, quantity
      FROM shop_order_items
      WHERE order_id = ?
      ORDER BY id
    `;
    connection.query(itemsSql, [order.id], (itemsError, items) => {
      if (itemsError) return callback(itemsError);
      return callback(null, { ...order, items });
    });
  });
}

function completeOrder(orderId, userId, stripeSessionId, callback) {
  connection.getConnection((connectionError, dbConnection) => {
    if (connectionError) return callback(connectionError);

    dbConnection.beginTransaction(transactionError => {
      if (transactionError) {
        dbConnection.release();
        return callback(transactionError);
      }

      const rollback = (error, result) => {
        dbConnection.rollback(() => {
          dbConnection.release();
          callback(error, result);
        });
      };

      dbConnection.query(
        'SELECT status, stripe_session_id FROM shop_orders WHERE id = ? AND user_id = ? FOR UPDATE',
        [orderId, userId],
        (lookupError, orders) => {
          if (lookupError) return rollback(lookupError);
          if (!orders.length) return rollback(null, null);

          const order = orders[0];
          if (order.status === 'paid' && order.stripe_session_id === stripeSessionId) {
            return dbConnection.commit(commitError => {
              if (commitError) return rollback(commitError);
              dbConnection.release();
              return callback(null, true);
            });
          }

          if (order.status !== 'pending' || order.stripe_session_id !== stripeSessionId) {
            return rollback(null, null);
          }

          dbConnection.query(
            "UPDATE shop_orders SET status = 'paid' WHERE id = ? AND user_id = ?",
            [orderId, userId],
            updateError => {
              if (updateError) return rollback(updateError);

              dbConnection.commit(commitError => {
                if (commitError) return rollback(commitError);
                dbConnection.release();
                return callback(null, true);
              });
            }
          );
        }
      );
    });
  });
}

function getOrdersByOwner(userId, callback) {
  const sql = `
    SELECT id, total_amount, status, created_at
    FROM shop_orders
    WHERE user_id = ? AND status = 'paid'
    ORDER BY created_at DESC, id DESC
  `;
  connection.query(sql, [userId], callback);
}

module.exports = {
  getActiveCategories,
  getActiveProducts,
  getActiveProductById,
  getProductsByIds,
  getCartItems,
  mergeCartItems,
  replaceCartItems,
  createPendingOrder,
  setCheckoutSession,
  getOrderForPayment,
  completeOrder,
  getOrdersByOwner
};
