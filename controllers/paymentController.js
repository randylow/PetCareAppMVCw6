const serviceBookingModel = require('../models/serviceBookingModel');
const Stripe = require('stripe');

function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

function getBooking(bookingId, ownerId) {
  return new Promise((resolve, reject) => {
    serviceBookingModel.getBookingForPayment(bookingId, ownerId, (error, booking) => {
      if (error) return reject(error);
      resolve(booking);
    });
  });
}

function renderPaymentResult(req, res, booking, paymentReference) {
  return res.render('paymentResult', {
    bookingId: booking.id,
    serviceName: booking.service_name,
    amount: Number(booking.booked_price),
    paymentStatus: 'APPROVED',
    bookingStatus: 'CONFIRMED',
    paymentReference,
    session: req.session
  });
}

exports.createCheckoutSession = async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(503).send('Payments are unavailable. Configure STRIPE_SECRET_KEY first.');
  }

  const bookingId = Number(req.params.bookingId);
  if (!Number.isInteger(bookingId) || bookingId < 1) {
    return res.status(400).send('Invalid booking ID.');
  }

  const ownerId = req.session.user.id;
  let booking;
  try {
    booking = await getBooking(bookingId, ownerId);
  } catch (error) {
    console.error('Error retrieving booking for payment:', error);
    return res.status(500).send('Unable to retrieve booking.');
  }

  if (!booking) return res.status(404).send('Booking not found.');
  if (booking.booking_status !== 'pending') {
    return res.status(409).send('This booking has already been processed.');
  }

  const amount = Number(booking.booked_price);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(500).send('Booking has an invalid amount.');
  }

  const appBaseUrl = (process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`)
    .replace(/\/+$/, '');
  let checkoutSession;
  try {
    checkoutSession = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'sgd',
          product_data: { name: booking.service_name },
          unit_amount: Math.round(amount * 100)
        },
        quantity: 1
      }],
      metadata: {
        bookingId: String(booking.id),
        ownerId: String(ownerId)
      },
      success_url: `${appBaseUrl}/payments/success/${booking.id}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appBaseUrl}/payments/cancel/${booking.id}`
    });
  } catch (error) {
    console.error('Stripe Checkout session creation failed:', error);
    return res.status(502).send('Unable to start checkout. Please try again.');
  }

  if (!checkoutSession.url) {
    return res.status(502).send('Stripe did not provide a checkout URL.');
  }

  return res.redirect(303, checkoutSession.url);
};

exports.checkoutSuccess = async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(503).send('Payments are unavailable. Configure STRIPE_SECRET_KEY first.');
  }

  const bookingId = Number(req.params.bookingId);
  const sessionId = req.query.session_id;
  if (!Number.isInteger(bookingId) || bookingId < 1 || typeof sessionId !== 'string') {
    return res.status(400).send('Invalid payment confirmation.');
  }

  let checkoutSession;
  try {
    checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (error) {
    console.error('Unable to verify Stripe Checkout session:', error);
    return res.status(502).send('Unable to verify payment. Please try again.');
  }

  const ownerId = req.session.user.id;
  if (
    checkoutSession.mode !== 'payment'
    || checkoutSession.status !== 'complete'
    || checkoutSession.payment_status !== 'paid'
    || checkoutSession.metadata?.bookingId !== String(bookingId)
    || checkoutSession.metadata?.ownerId !== String(ownerId)
  ) {
    return res.status(400).send('Stripe has not confirmed this payment.');
  }

  let booking;
  try {
    booking = await getBooking(bookingId, ownerId);
  } catch (error) {
    console.error('Error retrieving booking after payment:', error);
    return res.status(500).send('Unable to retrieve booking.');
  }

  if (!booking) return res.status(404).send('Booking not found.');

  const expectedAmount = Math.round(Number(booking.booked_price) * 100);
  if (checkoutSession.currency !== 'sgd' || checkoutSession.amount_total !== expectedAmount) {
    return res.status(400).send('Stripe payment details do not match this booking.');
  }

  if (booking.booking_status !== 'pending') {
    if (booking.payment_reference === checkoutSession.id && booking.payment_status === 'APPROVED') {
      return renderPaymentResult(req, res, booking, checkoutSession.id);
    }
    return res.status(409).send('This booking has already been processed.');
  }

  serviceBookingModel.recordPaymentResult(
    ownerId,
    bookingId,
    'APPROVED',
    checkoutSession.id,
    'CONFIRMED',
    (saveError, savedPayment) => {
      if (saveError) {
        console.error('Error saving Stripe payment result:', saveError);
        return res.status(500).send('Payment was confirmed, but the booking could not be updated.');
      }

      if (!savedPayment) {
        return res.status(409).send('This booking has already been processed.');
      }

      return renderPaymentResult(req, res, booking, checkoutSession.id);
    }
  );
};

exports.cancelCheckout = (req, res) => {
  req.flash('error', 'Checkout was canceled. Your booking is still pending.');
  return res.redirect('/bookings');
};
