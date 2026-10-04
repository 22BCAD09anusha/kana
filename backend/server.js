require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const Razorpay = require('razorpay');
const { db, admin } = require('./firebaseAdmin');
const { FieldValue } = require('firebase-admin/firestore');

const app = express();
app.use(cors());
app.use(express.json());

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Health check
app.get('/', (req, res) => {
  res.send('KANA Razorpay backend is running');
});

// 1. Create a Razorpay order — matches createRazorpayOrder() in paymentService.ts
app.post('/api/orders/razorpay', async (req, res) => {
  try {
    const {
      amountInPaise,
      cartLines,
      kitchenId, // this is the cook's uid — stored as cookId below to match orderService.ts
      customerId,
      customerName,
      deliveryAddress,
      instructions,
    } = req.body;

    if (!amountInPaise || !cartLines || !kitchenId || !customerId) {
      return res.status(400).json({ message: 'Missing required order fields' });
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
      deliveryAddress,
      instructions: instructions ?? null,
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
app.post('/api/orders/razorpay/verify', async (req, res) => {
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
app.post('/api/orders/cod', async (req, res) => {
  try {
    const {
      cartLines,
      kitchenId, // this is the cook's uid — stored as cookId below to match orderService.ts
      customerId,
      customerName,
      deliveryAddress,
      instructions,
      totalAmount,
    } = req.body;

    if (!cartLines || !kitchenId || !customerId || !deliveryAddress) {
      return res.status(400).json({ message: 'Missing required order fields' });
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
      deliveryAddress,
      instructions: instructions ?? null,
      total: totalAmount, // already in rupees from the client
      createdAt: FieldValue.serverTimestamp(),
    });

    res.json({ orderId });
  } catch (err) {
    console.error('COD order error:', err);
    res.status(500).json({ message: 'Could not place your order. Please try again.' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
