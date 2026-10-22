const { auth, db } = require('./firebaseAdmin');

async function main() {
  const account = process.argv[2];
  if (!account) {
    throw new Error('Usage: node grantAdminClaim.js <firebase-auth-uid-or-email>');
  }

  const user = account.includes('@')
    ? await auth.getUserByEmail(account.trim().toLowerCase())
    : await auth.getUser(account);
  await auth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    admin: true,
  });
  await db.collection('users').doc(user.uid).set({ role: 'admin' }, { merge: true });

  console.log(`Admin access granted to ${user.email ?? user.uid}. Sign out and sign back in to refresh the ID token.`);
}

main().catch((error) => {
  console.error('Could not grant admin access:', error);
  process.exitCode = 1;
});
