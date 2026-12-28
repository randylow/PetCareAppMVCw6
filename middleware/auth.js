// Auth Middleware
function isLoggedIn(req, res, next) {
  if (req.session.user) return next();
  res.redirect('/login');
}

function isAdmin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  const role = String(req.session.user?.role || '').toLowerCase();
  if (['admin', 'manager'].includes(role)) return next();
  return res.status(403).send('Access Denied!');
}

function isAdministrator(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  const role = String(req.session.user?.role || '').toLowerCase();
  if (role === 'admin') return next();
  return res.status(403).send('Access Denied!');
}

function isManager(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  const role = String(req.session.user?.role || '').toLowerCase();
  if (role === 'manager') return next();
  return res.status(403).send('Access Denied!');
}

module.exports = { isLoggedIn, isAdmin, isAdministrator, isManager };
