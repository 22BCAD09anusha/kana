require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const Razorpay = require('razorpay');
const { auth, db } = require('./firebaseAdmin');
const { FieldValue } = require('firebase-admin/firestore');
const { sendEmail } = require('./mailer');

const app = express();
app.use(cors());
app.use(express.json());

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

async function requireAdmin(req, res, next) {
  const authorization = req.headers.authorization || '';
  const idToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!idToken) return res.status(401).json({ message: 'Sign in with an admin account.' });

  try {
    const decoded = await auth.verifyIdToken(idToken);
    if (decoded.admin !== true) return res.status(403).json({ message: 'Admin access is required.' });
    req.adminUid = decoded.uid;
    next();
  } catch (error) {
    console.error('Admin token verification failed:', error);
    return res.status(401).json({ message: 'Your admin session is invalid. Sign in again.' });
  }
}

async function requireActiveUser(req, res, next) {
  const authorization = req.headers.authorization || '';
  const idToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!idToken) return res.status(401).json({ message: 'Sign in to continue.' });

  try {
    const decoded = await auth.verifyIdToken(idToken);
    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) return res.status(403).json({ message: 'An active KANA account is required.' });
    const profile = userSnap.data();
    if (profile.accountStatus === 'suspended') {
      return res.status(403).json({ message: profile.accountStatusReason || 'This account is blocked. Sign in to view its status.' });
    }
    req.userUid = decoded.uid;
    req.userProfile = profile;
    return next();
  } catch (error) {
    console.error('User token verification failed:', error);
    return res.status(401).json({ message: 'Your session is invalid. Sign in again.' });
  }
}

async function sendIssueDecisionEmail(issueId) {
  const issueRef = db.collection('issues').doc(issueId);
  const issueSnap = await issueRef.get();
  if (!issueSnap.exists) throw new Error('Customer report not found.');
  const issue = issueSnap.data();
  const customerSnap = await db.collection('users').doc(issue.customerId).get();
  const customer = customerSnap.exists ? customerSnap.data() : {};
  const authUser = await auth.getUser(issue.customerId);
  const refundNote = issue.status === 'refund_approved'
    ? ` Refund status: ${issue.paymentMethod === 'razorpay' ? 'processing' : 'approved. Please reply with your preferred payment details; KANA support will complete the refund within 2–3 working days.'}`
    : '';
  await sendEmail({
    to: customer.email || authUser.email,
    subject: `KANA update on your order report`,
    text: `Hi ${customer.name || 'KANA customer'}, KANA reviewed your report for order ${issue.orderId || issueId}. ${issue.adminResponse || issue.cookResponse || 'Your report has been reviewed.'}${refundNote}`,
  });
  await issueRef.update({ adminNotificationStatus: 'sent', adminNotificationSentAt: FieldValue.serverTimestamp() });
}

// Normalises what the customer picked at checkout. Anything other than an
// explicit 'self_pickup' is treated as a normal delivery order.
//
// For pickup we ALSO set fulfillmentMode = 'self_pickup' up front: the cook
// screen only backfills fulfillmentMode (from distance) when it's missing, so
// setting it here stops that logic from flipping a pickup order to delivery.
// For delivery it stays null so the existing distance-based logic still runs.
function fulfillmentFields(fulfillmentChoice) {
  const pickup = fulfillmentChoice === 'self_pickup';
  return {
    fulfillmentChoice: pickup ? 'self_pickup' : 'delivery',
    fulfillmentMode: pickup ? 'self_pickup' : null,
  };
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function mailResult(res, error, fallback) {
  console.error(fallback, error);
  const status = error.message && error.message.startsWith('SMTP is not configured') ? 503 : 500;
  return res.status(status).json({
    message: status === 503
      ? 'Email notifications are not configured on the backend. Set the SMTP environment variables and retry.'
      : fallback,
  });
}

// Health check
app.get('/', (req, res) => {
  res.send('KANA Razorpay backend is running');
});

app.get('/api/admin/summary', requireAdmin, async (req, res) => {
  try {
    const [usersSnapshot, ordersSnapshot] = await Promise.all([
      db.collection('users').get(),
      db.collection('orders').get(),
    ]);
    const users = usersSnapshot.docs.map((document) => document.data());
    const orders = ordersSnapshot.docs.map((document) => document.data());
    const cooks = users.filter((user) => user.role === 'cook');
    const revenue = orders.reduce((sum, order) => {
      const deliveredAndPaid = order.status === 'completed'
        && (order.paymentStatus === 'paid'
          || (order.paymentMethod === 'cod' && order.cashCollected === true)
          || (order.paymentMethod === 'razorpay' && typeof order.razorpayPaymentId === 'string'));
      return deliveredAndPaid && order.refundStatus !== 'processed'
        ? sum + (Number.isFinite(order.total) ? order.total : 0)
        : sum;
    }, 0);
    return res.json({
      customers: users.filter((user) => user.role === 'customer').length,
      cooks: cooks.length,
      orders: orders.length,
      deliveryPartners: users.filter((user) => user.role === 'delivery' && user.accountStatus !== 'suspended').length,
      pendingVerifications: cooks.filter((cook) => cook.verificationStatus === 'pending').length,
      revenue,
      completedOrders: orders.filter((order) => order.status === 'completed').length,
      cancelledOrders: orders.filter((order) => order.status === 'cancelled').length,
    });
  } catch (error) {
    console.error('Admin summary failed:', error);
    return res.status(500).json({ message: 'Could not load platform summary.' });
  }
});

app.get('/api/admin/records/:collection', requireAdmin, async (req, res) => {
  const allowedCollections = new Set(['users', 'orders', 'reviews', 'issues', 'dishes', 'supportMessages']);
  const collectionName = req.params.collection;
  if (!allowedCollections.has(collectionName)) {
    return res.status(400).json({ message: 'This collection is not available in the admin workspace.' });
  }

  function serialize(value) {
    if (value && typeof value.toDate === 'function' && typeof value.seconds === 'number') {
      return { seconds: value.seconds, nanoseconds: value.nanoseconds };
    }
    if (Array.isArray(value)) return value.map(serialize);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, serialize(nested)]));
    }
    return value;
  }

  try {
    const snapshot = await db.collection(collectionName).get();
    if (collectionName === 'users') {
      // Earlier versions disabled Firebase Auth accounts for pending cooks and
      // blocked users. Re-enable non-admin accounts so they can reach the
      // status-only screens; accountStatus and cook verification still gate
      // access to the platform.
      const userAccounts = snapshot.docs.filter((document) => document.data().role !== 'admin');
      const repairResults = await Promise.allSettled(userAccounts.map(async (document) => {
        const account = await auth.getUser(document.id);
        if (account.disabled) await auth.updateUser(document.id, { disabled: false });
      }));
      repairResults.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Could not restore sign-in for user ${userAccounts[index].id}:`, result.reason);
        }
      });
    }
    return res.json({
      records: snapshot.docs.map((document) => ({ ...serialize(document.data()), id: document.id })),
    });
  } catch (error) {
    console.error(`Admin ${collectionName} records read failed:`, error);
    return res.status(500).json({ message: `Could not load ${collectionName} for the admin workspace.` });
  }
});

app.get('/api/support/messages', requireActiveUser, async (req, res) => {
  try {
    const snapshot = await db.collection('supportMessages')
      .where('customerId', '==', req.userUid)
      .get();
    const messages = snapshot.docs.map((document) => {
      const data = document.data();
      const createdAt = data.createdAt && typeof data.createdAt.toDate === 'function'
        ? data.createdAt.toDate().toISOString()
        : null;
      return { ...data, id: document.id, createdAt };
    }).sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));
    return res.json({ messages });
  } catch (error) {
    console.error('Customer support conversation read failed:', error);
    return res.status(500).json({ message: 'Could not load your support conversation. Please try again.' });
  }
});

app.post('/api/support/messages', requireActiveUser, async (req, res) => {
  const body = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  if (!body) return res.status(400).json({ message: 'Write a message before sending.' });
  if (body.length > 2000) return res.status(400).json({ message: 'Messages must be 2,000 characters or fewer.' });
  if (req.userProfile.role !== 'customer') {
    return res.status(403).json({ message: 'Customer support messages are available to customer accounts.' });
  }

  try {
    const messageRef = db.collection('supportMessages').doc();
    await messageRef.set({
      threadId: req.userUid,
      customerId: req.userUid,
      customerName: req.userProfile.name || 'Customer',
      customerEmail: req.userProfile.email || '',
      senderId: req.userUid,
      senderRole: 'customer',
      senderName: req.userProfile.name || 'Customer',
      body,
      createdAt: FieldValue.serverTimestamp(),
    });
    return res.status(201).json({ message: 'Your message was sent.', id: messageRef.id });
  } catch (error) {
    console.error('Customer support message send failed:', error);
    return res.status(500).json({ message: 'Could not send your message. Please try again.' });
  }
});

app.post('/api/admin/support/:threadId/reply', requireAdmin, async (req, res) => {
  const body = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  if (!body) return res.status(400).json({ message: 'Write a reply before sending.' });
  if (body.length > 2000) return res.status(400).json({ message: 'Replies must be 2,000 characters or fewer.' });

  try {
    const threadId = req.params.threadId;
    const messagesRef = db.collection('supportMessages');
    const matchingMessages = await messagesRef.where('threadId', '==', threadId).limit(1).get();
    const original = matchingMessages.empty ? await messagesRef.doc(threadId).get() : matchingMessages.docs[0];
    if (!original.exists || original.data().senderRole !== 'customer') {
      return res.status(404).json({ message: 'Support conversation not found.' });
    }

    const adminProfile = await db.collection('users').doc(req.adminUid).get();
    await messagesRef.add({
      threadId,
      customerId: original.data().customerId,
      customerName: original.data().customerName,
      customerEmail: original.data().customerEmail,
      senderId: req.adminUid,
      senderRole: 'admin',
      senderName: adminProfile.exists ? adminProfile.data().name || 'KANA Admin' : 'KANA Admin',
      body,
      createdAt: FieldValue.serverTimestamp(),
    });
    return res.json({ message: 'Reply sent.' });
  } catch (error) {
    console.error('Admin support reply failed:', error);
    return res.status(500).json({ message: 'Could not send the reply.' });
  }
});

// Cook accounts can sign in to check application status; only verified cooks
// receive selling permissions from the Firestore rules.
app.post('/api/cooks/submit-for-review', async (req, res) => {
  const authorization = req.headers.authorization || '';
  const idToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!idToken) return res.status(401).json({ message: 'Sign in to submit your cook application.' });

  try {
    const decoded = await auth.verifyIdToken(idToken);
    const userRef = db.collection('users').doc(decoded.uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists || userSnap.data().role !== 'cook') {
      return res.status(403).json({ message: 'Only cook registrations can be submitted for review.' });
    }
    const cook = userSnap.data();
    if (cook.accountStatus === 'suspended') {
      return res.status(403).json({ message: 'This account is blocked and cannot resubmit an application.' });
    }
    if (!/^\d{14}$/.test(cook.fssaiNumber || '') || !cook.fssaiUrl || cook.verificationStatus !== 'pending') {
      return res.status(400).json({ message: 'Submit a valid FSSAI number and certificate before requesting review.' });
    }

    await userRef.update({
      adminNotificationType: 'cook_application',
      adminNotificationStatus: 'status_only',
    });
    return res.json({ status: 'pending', message: 'Application submitted. Sign in to check its status; selling features unlock after Admin approval.' });
  } catch (error) {
    if (error.code === 'auth/invalid-id-token' || error.code === 'auth/id-token-expired') {
      return res.status(401).json({ message: 'Your session expired. Sign in again.' });
    }
    return mailResult(res, error, 'Could not submit the cook application for review.');
  }
});

app.post('/api/admin/cooks/:uid/fssai', requireAdmin, async (req, res) => {
  const { decision, note = '' } = req.body || {};
  if (!['verified', 'rejected'].includes(decision)) {
    return res.status(400).json({ message: 'Choose verified or rejected.' });
  }
  if (decision === 'rejected' && (typeof note !== 'string' || !note.trim() || note.length > 300)) {
    return res.status(400).json({ message: 'Add a rejection note of up to 300 characters.' });
  }

  try {
    const uid = req.params.uid;
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists || userSnap.data().role !== 'cook') {
      return res.status(404).json({ message: 'Cook account not found.' });
    }
    const cook = userSnap.data();
    if (!cook.fssaiNumber || !cook.fssaiUrl) {
      return res.status(409).json({ message: 'A license number and uploaded certificate are required before approval.' });
    }
    if (cook.accountStatus === 'suspended') {
      return res.status(409).json({ message: 'This cook is suspended for an account issue. Review and restore access from People instead.' });
    }

    const approved = decision === 'verified';
    await userRef.update({
      fssaiVerified: approved,
      verificationStatus: decision,
      fssaiReviewedBy: req.adminUid,
      fssaiReviewedAt: FieldValue.serverTimestamp(),
      fssaiReviewNote: typeof note === 'string' && note.trim() ? note.trim().slice(0, 300) : null,
      accountStatus: 'active',
      adminNotificationType: 'fssai_decision',
      adminNotificationStatus: 'status_only',
    });
    const claims = { ...((await auth.getUser(uid)).customClaims || {}) };
    delete claims.accountBlocked;
    await auth.setCustomUserClaims(uid, claims);
    await auth.updateUser(uid, { disabled: false });
    return res.json({ status: decision, notification: 'status_only' });
  } catch (error) {
    if (error.code === 'auth/user-not-found') return res.status(404).json({ message: 'Cook account not found.' });
    return mailResult(res, error, 'Could not complete the FSSAI review.');
  }
});

app.post('/api/admin/users/:uid/status', requireAdmin, async (req, res) => {
  const { blocked, reason = '' } = req.body || {};
  if (typeof blocked !== 'boolean' || typeof reason !== 'string' || reason.length > 500) {
    return res.status(400).json({ message: 'Provide a blocked status and a reason up to 500 characters.' });
  }

  try {
    const uid = req.params.uid;
    if (uid === req.adminUid) return res.status(400).json({ message: 'You cannot suspend your own administrator account.' });
    const [userSnap, authUser] = await Promise.all([
      db.collection('users').doc(uid).get(),
      auth.getUser(uid),
    ]);
    if (!userSnap.exists) return res.status(404).json({ message: 'Account not found.' });
    const target = userSnap.data();
    if (target.role === 'admin') return res.status(403).json({ message: 'Administrator accounts cannot be suspended from this screen.' });
    if (target.role === 'cook' && blocked === false
      && (target.fssaiVerified !== true || target.verificationStatus !== 'verified')) {
      return res.status(409).json({ message: 'Cook access can only be restored after FSSAI approval.' });
    }
    if (blocked && !reason.trim()) return res.status(400).json({ message: 'Provide a reason before blocking an account.' });

    const updatedClaims = { ...authUser.customClaims, accountBlocked: blocked };
    if (!blocked) delete updatedClaims.accountBlocked;
    await db.collection('users').doc(uid).update({
      accountStatus: blocked ? 'suspended' : 'active',
      accountStatusReason: blocked ? reason.trim() : null,
      accountStatusChangedAt: FieldValue.serverTimestamp(),
      accountStatusChangedBy: req.adminUid,
      adminNotificationType: 'account_status',
      adminNotificationStatus: 'status_only',
    });
    await auth.setCustomUserClaims(uid, updatedClaims);
    await auth.updateUser(uid, { disabled: false });
    return res.json({ accountStatus: blocked ? 'suspended' : 'active', notification: 'status_only' });
  } catch (error) {
    if (error.code === 'auth/user-not-found') return res.status(404).json({ message: 'Account not found.' });
    return mailResult(res, error, 'Could not update the account status.');
  }
});

app.post('/api/admin/issues/:issueId/decision', requireAdmin, async (req, res) => {
  const { status, message } = req.body || {};
  if (!['refund_approved', 'rejected', 'resolved'].includes(status)
    || typeof message !== 'string' || !message.trim() || message.length > 500) {
    return res.status(400).json({ message: 'Provide a valid report decision and a message up to 500 characters.' });
  }
  const issueRef = db.collection('issues').doc(req.params.issueId);
  try {
    const orderId = await db.runTransaction(async (transaction) => {
      const issueSnap = await transaction.get(issueRef);
      if (!issueSnap.exists) {
        const error = new Error('Customer report not found.');
        error.statusCode = 404;
        throw error;
      }
      const issue = issueSnap.data();
      const resolvedOrderId = issue.orderId || issueSnap.id;
      const orderRef = db.collection('orders').doc(resolvedOrderId);
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists || orderSnap.data().customerId !== issue.customerId
        || orderSnap.data().cookId !== issue.cookId) {
        const error = new Error('The report does not match its order.');
        error.statusCode = 409;
        throw error;
      }
      if (issue.status !== 'open') {
        const error = new Error('This customer report has already been decided.');
        error.statusCode = 409;
        throw error;
      }
      const order = orderSnap.data();
      transaction.update(issueRef, {
        status,
        adminResponse: message.trim(),
        resolvedAt: FieldValue.serverTimestamp(),
        adminNotificationStatus: 'pending',
      });
      if (status === 'refund_approved' && order.paymentMethod === 'razorpay') {
        transaction.update(orderRef, { refundStatus: 'pending', updatedAt: FieldValue.serverTimestamp() });
      }
      return resolvedOrderId;
    });

    let emailSent = true;
    try {
      await sendIssueDecisionEmail(req.params.issueId);
    } catch (emailError) {
      emailSent = false;
      console.error('Customer report decision saved but notification email failed:', emailError);
    }
    return res.json({ orderId, emailSent });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Could not save the report decision.' });
  }
});

app.post('/api/admin/issues/:issueId/notification/retry', requireAdmin, async (req, res) => {
  try {
    const issueSnap = await db.collection('issues').doc(req.params.issueId).get();
    if (!issueSnap.exists) return res.status(404).json({ message: 'Customer report not found.' });
    if (!['refund_approved', 'rejected', 'resolved'].includes(issueSnap.data().status)
      || issueSnap.data().adminNotificationStatus !== 'pending') {
      return res.status(409).json({ message: 'No report notification email is pending.' });
    }
    await sendIssueDecisionEmail(req.params.issueId);
    return res.json({ emailSent: true });
  } catch (error) {
    return mailResult(res, error, 'Could not resend the customer report email.');
  }
});

// 1. Create a Razorpay order — matches createRazorpayOrder() in paymentService.ts
app.post('/api/orders/razorpay', requireActiveUser, async (req, res) => {
  try {
    const {
      amountInPaise,
      cartLines,
      kitchenId, // this is the cook's uid — stored as cookId below to match orderService.ts
      customerId,
      customerName,
      deliveryAddress,
      instructions,
      fulfillmentChoice,
    } = req.body;

    if (!amountInPaise || !cartLines || !kitchenId || !customerId) {
      return res.status(400).json({ message: 'Missing required order fields' });
    }
    if (req.userProfile.role !== 'customer' || customerId !== req.userUid) {
      return res.status(403).json({ message: 'Only the signed-in customer can create this order.' });
    }

    // TODO: recompute amountInPaise server-side from cartLines + a trusted
    // price list (Firestore dishes collection) instead of trusting the
    // client's amount. Skipping this lets a modified client pay less than
    // the real total.

    const razorpayOrder = await razorpay.orders.create({
      amount: Math.round(amountInPaise),
      currency: 'INR',
      receipt: `receipt_${Date.now()}`,
    });

    // Track a "pending" order so /verify-payment has something to flip to "paid".
    //
    // `status` here is the KITCHEN-FULFILLMENT status that CookOrders.tsx /
    // orderService.ts drive (pending -> accepted -> preparing ->
    // out_for_delivery -> completed / cancelled). It starts at 'pending' and
    // is only ever advanced by the cook tapping through the order screen —
    // this endpoint and /verify below must never write anything else into it.
    //
    // `paymentStatus` is the separate, payment-specific field: it starts
    // 'pending' and is flipped to 'paid' by /verify once the signature checks
    // out. Keeping these two fields apart is what orderService.ts assumes.
    await db.collection('orders').doc(razorpayOrder.id).set({
      orderId: razorpayOrder.id,
      status: 'pending',
      paymentStatus: 'pending',
      paymentMethod: 'razorpay',
      cartLines,
      cookId: kitchenId,
      customerId,
      customerName: customerName ?? null,
      deliveryAddress: deliveryAddress ?? '',
      instructions: instructions ?? null,
      ...fulfillmentFields(fulfillmentChoice),
      total: amountInPaise / 100, // orderService.ts's Order.total is rupees, not paise
      createdAt: FieldValue.serverTimestamp(),
    });

    res.json({
      id: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID, // public key — safe to expose to frontend
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ message: 'Could not start payment. Please try again.' });
  }
});

// 2. Verify payment signature — matches the verify call inside openRazorpayCheckout()
app.post('/api/orders/razorpay/verify', requireActiveUser, async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing payment verification fields' });
    }

    const body = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ message: 'Invalid payment signature' });
    }

    const orderRef = db.collection('orders').doc(razorpay_order_id);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return res.status(404).json({ message: 'Order not found' });
    }
    if (req.userProfile.role !== 'customer' || orderSnap.data().customerId !== req.userUid) {
      return res.status(403).json({ message: 'This payment does not belong to the signed-in customer.' });
    }

    // Only paymentStatus changes here — `status` (kitchen fulfillment) stays
    // 'pending' exactly as it was set at creation, so the order now shows up
    // correctly as a new order on the cook's screen.
    await orderRef.update({
      paymentStatus: 'paid',
      razorpayPaymentId: razorpay_payment_id,
    });

    res.json({ orderId: razorpay_order_id });
  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ message: 'Payment verification failed.' });
  }
});

// 3. Cash-on-delivery order — matches placeCodOrder() in paymentService.ts
app.post('/api/orders/cod', requireActiveUser, async (req, res) => {
  try {
    const {
      cartLines,
      kitchenId, // this is the cook's uid — stored as cookId below to match orderService.ts
      customerId,
      customerName,
      deliveryAddress,
      instructions,
      totalAmount,
      fulfillmentChoice,
    } = req.body;

    const isPickup = fulfillmentChoice === 'self_pickup';

    // Self-pickup orders have no delivery address to validate.
    if (!cartLines || !kitchenId || !customerId || (!isPickup && !deliveryAddress)) {
      return res.status(400).json({ message: 'Missing required order fields' });
    }
    if (req.userProfile.role !== 'customer' || customerId !== req.userUid) {
      return res.status(403).json({ message: 'Only the signed-in customer can create this order.' });
    }

    const orderId = `cod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // Same split as the Razorpay flow above: `status` is the kitchen-flow
    // status and starts at 'pending' so it shows up on the cook's orders
    // screen; COD's "payment happens on delivery" fact lives in
    // `paymentStatus` instead, not in `status`.
    await db.collection('orders').doc(orderId).set({
      orderId,
      status: 'pending',
      paymentStatus: 'unpaid', // collected on delivery
      paymentMethod: 'cod',
      cartLines,
      cookId: kitchenId,
      customerId,
      customerName: customerName ?? null,
      deliveryAddress: deliveryAddress ?? '',
      instructions: instructions ?? null,
      ...fulfillmentFields(fulfillmentChoice),
      total: totalAmount, // already in rupees from the client
      createdAt: FieldValue.serverTimestamp(),
    });

    res.json({ orderId });
  } catch (err) {
    console.error('COD order error:', err);
    res.status(500).json({ message: 'Could not place your order. Please try again.' });
  }
});

// Issue the approved full online refund. Admin claim is verified server-side;
// the browser never receives the Razorpay secret.
app.post('/api/admin/orders/:orderId/refund', requireAdmin, async (req, res) => {
  const orderRef = db.collection('orders').doc(req.params.orderId);
  let refundDetails;
  let providerRefund;

  try {
    refundDetails = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(orderRef);
      if (!snapshot.exists) {
        const error = new Error('Order not found.');
        error.statusCode = 404;
        throw error;
      }

      const order = snapshot.data();
      if (order.refundStatus === 'processed') {
        return { alreadyProcessed: true, refundId: order.razorpayRefundId ?? null };
      }
      if (order.refundStatus !== 'pending') {
        const error = new Error('This order does not have a pending refund request.');
        error.statusCode = 409;
        throw error;
      }
      if (order.paymentMethod !== 'razorpay' || !order.razorpayPaymentId || !Number.isFinite(order.total) || order.total <= 0) {
        const error = new Error('This order is missing a valid online payment reference.');
        error.statusCode = 400;
        throw error;
      }

      transaction.update(orderRef, {
        refundStatus: 'processing',
        refundRequestedBy: req.adminUid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        alreadyProcessed: false,
        paymentId: order.razorpayPaymentId,
        amount: Math.round(order.total * 100),
      };
    });

    if (refundDetails.alreadyProcessed) {
      return res.json({ refundStatus: 'processed', refundId: refundDetails.refundId });
    }

    providerRefund = await razorpay.payments.refund(refundDetails.paymentId, {
      amount: refundDetails.amount,
      notes: { orderId: req.params.orderId, requestedBy: req.adminUid },
    });

    await orderRef.update({
      refundStatus: 'processed',
      razorpayRefundId: providerRefund.id,
      refundProcessedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return res.json({ refundStatus: 'processed', refundId: providerRefund.id });
  } catch (error) {
    console.error('Admin refund failed:', error);
    if (providerRefund) {
      return res.status(500).json({
        message: `Razorpay created refund ${providerRefund.id}, but KANA could not save its status. Do not retry; reconcile this refund in Razorpay.`,
      });
    }
    if (refundDetails && !refundDetails.alreadyProcessed) {
      await orderRef.update({
        refundStatus: 'pending',
        refundError: error.message || 'Razorpay refund failed.',
        updatedAt: FieldValue.serverTimestamp(),
      }).catch((updateError) => console.error('Could not reset failed refund:', updateError));
    }
    return res.status(error.statusCode || 500).json({
      message: error.message || 'Could not issue the refund. Please retry from the admin dashboard.',
    });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
