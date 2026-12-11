/* Promote an existing user to admin:  npm run make-admin -- someone@example.com */
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- <email>');
  process.exit(1);
}
await connectDB(env.MONGODB_URI, { dnsServers: env.DNS_SERVERS });
const res = await User.updateOne({ email }, { $set: { role: 'admin' } });
console.log(res.matchedCount ? `✔ ${email} is now an admin` : `✘ No user with email ${email}`);
await mongoose.disconnect();
