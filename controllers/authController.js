const userModel = require('../models/userModel');
const { sha256Hash } = require('../helpers/hash');

// Sign Up Page
function signupForm(req, res) {
  res.render('signup', {
    session: req.session,
    errors: req.flash('error')
  });
}

// Handle Sign Up Submission
function signup(req, res) {
  const { username, password, name, role, adminSecurityPassword } = req.body;
  if (role !== 'user' && role !== 'admin') {
    req.flash('error', 'Please select a valid account role.');
    return res.redirect('/signup');
  }

  if (role === 'admin' &&
      (!process.env.ADMIN_SIGNUP_KEY || adminSecurityPassword !== process.env.ADMIN_SIGNUP_KEY)) {
    req.flash('error', 'The admin security password is incorrect.');
    return res.redirect('/signup');
  }

  const hashedPassword = sha256Hash(password);

  userModel.createUser(username, hashedPassword, name, role, (err, result) => {
    if (err) {
      console.error('Error creating user:', err);
      req.flash('error', 'Sign up failed. Please try again.');
      return res.redirect('/signup');
    }

    req.flash('success', 'Account created successfully. You can add a pet after logging in.');
    res.redirect('/login');
  });
}

// Login Page
function loginForm(req, res) {
  res.render('login', {
    messages: req.flash('success'),
    errors: req.flash('error'),
    session: req.session
  });
}

// Handle Login
function login(req, res) {
  const { username, password } = req.body;
  const hashedPassword = sha256Hash(password);
  
  userModel.findByCredentials(username, hashedPassword, (err, results) => {
    if (err) {
      console.error('Login query error:', err);
      req.flash('error', 'Unable to log in. Please check database setup.');
      return res.redirect('/login');
    }

    if (results.length > 0) {
      if (results[0].is_frozen) {
        req.flash('error', 'Your account is frozen. Please contact pageembroidery123@gmail.com for assistance.');
        return res.redirect('/login');
      }

      req.session.user = results[0];
      if (results[0].role === 'manager') {
        res.redirect('/manager/dashboard');
      } else if (results[0].role === 'admin') {
        res.redirect('/admin/dashboard');
      } else {
        res.redirect('/journals');
      }
    } else {
      req.flash('error', 'Invalid username or password.');
      return res.redirect('/login');
    }
  });
}

// Logout
function logout(req, res) {
  req.session.destroy();
  res.redirect('/login');
}

module.exports = { signupForm, signup, loginForm, login, logout };
