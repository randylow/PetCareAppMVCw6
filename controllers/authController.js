const userModel = require('../models/userModel');
const shopModel = require('../models/shopModel');
const { sha256Hash } = require('../helpers/hash');

function getSafeReturnTo(value) {
  if (
    typeof value !== 'string'
    || !value.startsWith('/')
    || value.startsWith('//')
    || value.includes('\\')
    || /[\r\n]/.test(value)
  ) {
    return '';
  }
  return value;
}

function authPath(path, returnTo) {
  const safeReturnTo = getSafeReturnTo(returnTo);
  return safeReturnTo ? `${path}?returnTo=${encodeURIComponent(safeReturnTo)}` : path;
}

function getGuestCart(req) {
  if (!Array.isArray(req.session.shopCart)) return [];
  return req.session.shopCart.filter(item =>
    Number.isInteger(item.productId)
    && item.productId > 0
    && Number.isInteger(item.quantity)
    && item.quantity > 0
    && item.quantity <= 2147483647
  );
}

// Sign Up Page
function signupForm(req, res) {
  res.render('signup', {
    session: req.session,
    returnTo: getSafeReturnTo(req.query.returnTo),
    errors: req.flash('error')
  });
}

// Handle Sign Up Submission
function signup(req, res) {
  const { username, password, name, role, adminSecurityPassword } = req.body;
  const returnTo = getSafeReturnTo(req.body.returnTo);
  if (role !== 'user' && role !== 'admin') {
    req.flash('error', 'Please select a valid account role.');
    return res.redirect(authPath('/signup', returnTo));
  }

  if (role === 'admin' &&
      (!process.env.ADMIN_SIGNUP_KEY || adminSecurityPassword !== process.env.ADMIN_SIGNUP_KEY)) {
    req.flash('error', 'The admin security password is incorrect.');
    return res.redirect(authPath('/signup', returnTo));
  }

  const hashedPassword = sha256Hash(password);

  userModel.createUser(username, hashedPassword, name, role, (err, result) => {
    if (err) {
      console.error('Error creating user:', err);
      req.flash('error', 'Sign up failed. Please try again.');
      return res.redirect(authPath('/signup', returnTo));
    }

    shopModel.mergeCartItems(result.insertId, getGuestCart(req), cartError => {
      if (cartError) {
        console.error('Error saving guest shop cart after signup:', cartError);
        req.flash('error', 'Your account was created, but your cart could not be saved. It will be retried after login.');
      } else {
        req.session.shopCart = [];
        req.flash('success', 'Account created successfully. Please log in to continue to your cart.');
      }
      return res.redirect(authPath('/login', returnTo));
    });
  });
}

// Login Page
function loginForm(req, res) {
  res.render('login', {
    messages: req.flash('success'),
    errors: req.flash('error'),
    returnTo: getSafeReturnTo(req.query.returnTo),
    session: req.session
  });
}

// Handle Login
function login(req, res) {
  const { username, password } = req.body;
  const returnTo = getSafeReturnTo(req.body.returnTo);
  const hashedPassword = sha256Hash(password);
  
  userModel.findByCredentials(username, hashedPassword, (err, results) => {
    if (err) {
      console.error('Login query error:', err);
      req.flash('error', 'Unable to log in. Please check database setup.');
      return res.redirect(authPath('/login', returnTo));
    }

    if (results.length > 0) {
      if (results[0].is_frozen) {
        req.flash('error', 'Your account is frozen. Please contact Petservice@gmail.com for assistance.');
        return res.redirect(authPath('/login', returnTo));
      }

      shopModel.mergeCartItems(results[0].id, getGuestCart(req), cartError => {
        if (cartError) {
          console.error('Error merging guest shop cart after login:', cartError);
          req.flash('error', 'Unable to load your saved cart. Please try logging in again.');
          return res.redirect(authPath('/login', returnTo));
        }

        req.session.shopCart = [];
        req.session.user = results[0];
        if (returnTo) return res.redirect(returnTo);
        if (results[0].role === 'manager') return res.redirect('/manager/dashboard');
        if (results[0].role === 'admin') return res.redirect('/admin/dashboard');
        return res.redirect('/journals');
      });
    } else {
      req.flash('error', 'Invalid username or password.');
      return res.redirect(authPath('/login', returnTo));
    }
  });
}

// Logout
function logout(req, res) {
  req.session.destroy();
  res.redirect('/login');
}

module.exports = { signupForm, signup, loginForm, login, logout };
