const express = require('express');
const router = express.Router();
const { isAdmin, isAdministrator, isManager } = require('../middleware/auth');
const adminController = require('../controllers/adminController');

router.get('/admin/dashboard', isAdmin, adminController.dashboard);
router.get('/admin/users', isAdmin, adminController.listUsers);
router.get('/admin/users/:id', isAdmin, adminController.viewUserDetails);
router.get('/admin/users/delete/:id', isAdmin, adminController.deleteUser);
router.post('/admin/users/:id/freeze', isAdministrator, adminController.setUserFrozen);
router.get('/admin/bookings', isAdmin, adminController.listBookings);
router.post('/admin/bookings/:id/status', isAdmin, adminController.updateBookingStatus);
router.get('/manager/dashboard', isManager, adminController.dashboard);
router.get('/manager/users', isManager, adminController.listUsers);
router.get('/manager/users/:id', isManager, adminController.viewUserDetails);
router.get('/manager/users/delete/:id', isManager, adminController.deleteUser);
router.get('/manager/bookings', isManager, adminController.listBookings);
router.post('/manager/bookings/:id/status', isManager, adminController.updateBookingStatus);

module.exports = router;
