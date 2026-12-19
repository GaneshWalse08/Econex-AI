import mongoose from 'mongoose';

/**
 * One document per login. The cookie's token names its session, and every request checks that the session still exists,
 * so logging out really ends it: a copied cookie stops working at once instead of after the token's lifetime.
 */
const sessionSchema = new mongoose.Schema({
  _id: String, // random id, also the token's "sid"
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } }, // MongoDB removes old sessions itself
}, { versionKey: false });

export const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema);
