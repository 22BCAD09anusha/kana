// cleanupTestOrders.js — put this next to server.js and firebaseAdmin.js.
//
// Clears out leftover test orders so they stop showing up on the cook's
// "Active" list (stuck on "Mark out for delivery", "Preparing", etc).
//
//   node cleanupTestOrders.js                     -> DRY RUN: only lists what it would touch
//   node cleanupTestOrders.js --apply             -> marks them 'cancelled' (kept under "All")
//   node cleanupTestOrders.js --apply --delete    -> permanently deletes them
//
// Optional filters (combine with any of the above):
//   --cook=<cookUid>        only orders for that kitchen
//   --before=2026-10-13     only orders created before that date (YYYY-MM-DD)
//
// This runs against whatever Firestore project firebaseAdmin.js points to,
// so check the dry-run output first.

require('dotenv').config();
const { db } = require('./firebaseAdmin');

const ACTIVE = ['pending', 'accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup'];

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};

(async () => {
  const apply = flag('apply');
  const del = flag('delete');
  const cookId = value('cook');
  const before = value('before');
  const beforeMs = before ? new Date(`${before}T00:00:00`).getTime() : null;

  if (before && Number.isNaN(beforeMs)) {
    console.error('Bad --before date. Use YYYY-MM-DD.');
    process.exit(1);
  }

  // Filter in JS (not in the query) so no composite Firestore index is needed.
  const snap = await db.collection('orders').get();
  const targets = snap.docs.filter((d) => {
    const o = d.data();
    if (!ACTIVE.includes(o.status)) return false;
    if (cookId && o.cookId !== cookId) return false;
    if (beforeMs != null) {
      const created = o.createdAt?.toMillis?.();
      if (created == null || created >= beforeMs) return false;
    }
    return true;
  });

  console.log(`${targets.length} active order(s) match.`);
  targets.forEach((d) => {
    const o = d.data();
    console.log(` - ${d.id}  status=${o.status}  total=₹${o.total}  cook=${o.cookId}`);
  });

  if (!apply) {
    console.log('\nDry run only — nothing changed. Re-run with --apply to proceed.');
    return;
  }

  // Firestore batches are capped at 500 writes.
  for (let i = 0; i < targets.length; i += 400) {
    const batch = db.batch();
    targets.slice(i, i + 400).forEach((d) => {
      if (del) batch.delete(d.ref);
      else batch.update(d.ref, { status: 'cancelled' });
    });
    await batch.commit();
  }
  console.log(`\nDone: ${del ? 'deleted' : 'cancelled'} ${targets.length} order(s).`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
