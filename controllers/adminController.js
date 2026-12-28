const userModel = require('../models/userModel');
const petModel = require('../models/petModel');
const journalModel = require('../models/journalModel');
const serviceBookingModel = require('../models/serviceBookingModel');

function dashboard(req, res) {
  res.render('adminDashboard', { session: req.session });
}

// View All Users
function listUsers(req, res) {
  userModel.getAllUsers((err, results) => {
    if (err) return res.send('Error loading users');

    res.render('adminUsers', {
      users: results,
      session: req.session
    });
  });
}

// View user's profile
function viewUserDetails(req, res) {
  const userId = req.params.id;

  userModel.getUserById(userId, (err, userResults) => {
    if (err || userResults.length === 0) return res.send('User not found');

    petModel.getPetsByOwner(userId, (err2, petResults) => {
      if (err2) return res.send('Error retrieving pet info');

      journalModel.getJournalsByOwner(userId, (err3, journalResults) => {
        if (err3) return res.send('Error retrieving journal entries');

        serviceBookingModel.getBookingsByOwner(userId, (err4, bookingResults) => {
          if (err4) return res.send('Error retrieving bookings');

          res.render('adminUserDetails', {
            user: userResults[0],
            pets: petResults,
            journals: journalResults,
            bookings: bookingResults,
            session: req.session
          });
        });
      });
    });
  });
}

function listBookings(req, res) {
  serviceBookingModel.getAllBookings((error, bookings) => {
    if (error) {
      console.error('Error loading all bookings:', error);
      return res.status(500).send('Unable to load bookings.');
    }

    res.render('adminBookings', {
      bookings,
      session: req.session
    });
  });
}

function updateBookingStatus(req, res) {
  const bookingId = Number(req.params.id);
  const bookingStatus = String(req.body.bookingStatus || '').toLowerCase();
  const allowedStatuses = ['pending', 'rejected', 'done'];

  if (!Number.isInteger(bookingId) || bookingId < 1 || !allowedStatuses.includes(bookingStatus)) {
    return res.status(400).send('Invalid booking status.');
  }

  serviceBookingModel.updateBookingStatus(bookingId, bookingStatus, (error, result) => {
    if (error) {
      console.error('Error updating booking status:', error);
      return res.status(500).send('Unable to update booking status.');
    }
    if (!result.affectedRows) return res.status(404).send('Booking not found.');

    const managementPath = req.session.user.role === 'manager' ? '/manager/bookings' : '/admin/bookings';
    return res.redirect(managementPath);
  });
}

// Delete Users
function deleteUser(req, res) {
  const userId = req.params.id;
  console.log(userId);
  userModel.deleteUser(userId, (err) => {
    if (err) {
      console.error('Error deleting user:', err);
      return res.send('Error deleting user');
    }
    const managementPath = req.session.user.role === 'manager' ? '/manager/users' : '/admin/users';
    res.redirect(managementPath);
  });
}

function setUserFrozen(req, res) {
  const userId = Number(req.params.id);
  const frozenValue = String(req.body.isFrozen);

  if (!Number.isInteger(userId) || userId < 1 || !['0', '1'].includes(frozenValue)) {
    return res.status(400).send('Invalid account freeze request.');
  }

  userModel.getUserById(userId, (lookupError, users) => {
    if (lookupError) {
      console.error('Error checking account before freeze update:', lookupError);
      return res.status(500).send('Unable to update account status.');
    }

    if (!users.length || users[0].role !== 'user') {
      return res.status(404).send('User account not found.');
    }

    userModel.setUserFrozen(userId, Number(frozenValue), (updateError) => {
      if (updateError) {
        console.error('Error updating user account freeze status:', updateError);
        return res.status(500).send('Unable to update account status.');
      }

      return res.redirect('/admin/users');
    });
  });
}

module.exports = {
  dashboard,
  listUsers,
  viewUserDetails,
  listBookings,
  updateBookingStatus,
  deleteUser,
  setUserFrozen
};
