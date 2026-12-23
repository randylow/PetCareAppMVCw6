const userModel = require('../models/userModel');
const { sha256Hash } = require('../helpers/hash');

// Sign Up Page
function signupForm(req, res) {
  res.render('signup', { session: req.session });
}

// Handle Sign Up Submission
function signup(req, res) {
  const { username, password, name, role } = req.body;
  const selectedRole = role === 'manager' ? 'manager' : 'user';

  if (role && role !== 'manager' && role !== 'user') {
    req.flash('error', 'Invalid account role.');
    return res.redirect('/signup');
  }

  if (selectedRole === 'manager') {
    return userModel.countManagers((countErr, countResults) => {
      if (countErr) {
        console.error('Error checking manager count:', countErr);
        req.flash('error', 'Sign up failed. Please try again.');
        return res.redirect('/signup');
      }

      if (countResults[0].count > 0) {
        req.flash('error', 'A manager account already exists.');
        return res.redirect('/signup');
      }

      createUser();
    });
  }

  createUser();

  function createUser() {
    const hashedPassword = sha256Hash(password);
    userModel.createUser(username, hashedPassword, name, selectedRole, (err, result) => {
      if (err) {
        console.error('Error creating user:', err);
        req.flash('error', 'Sign up failed. Please try again.');
        return res.redirect('/signup');
      }

      req.flash('success', 'Account created successfully. You can add a pet after logging in.');
      res.redirect('/login');
    });
  }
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
