// Auth Middleware
function isLoggedIn(req, res, next) {
  if (req.session.user) return next();
  res.redirect('/login');
}

function isAdmin(req, res, next) {
  if (req.session.user && ['admin', 'manager'].includes(req.session.user.role)) return next();
  res.send('Access Denied!');
}

function isManager(req, res, next) {
  if (req.session.user && req.session.user.role === 'manager') return next();
  res.send('Access Denied!');
}

module.exports = { isLoggedIn, isAdmin, isManager };
