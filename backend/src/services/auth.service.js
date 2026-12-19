import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

// A real bcrypt hash of a random string. Comparing against it when the email does not exist
// keeps login timing similar for unknown and known emails (reduces account enumeration).
const DUMMY_HASH = bcrypt.hashSync('econex-timing-equaliser', 10);

/** Starts a login session and returns its signed token. */
export async function startSession(user) {
  const sid = randomBytes(24).toString('base64url');
  const token = jwt.sign({ sub: user._id.toString(), tv: user.tokenVersion, sid }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN });
  await Session.create({ _id: sid, userId: user._id, expiresAt: new Date(jwt.decode(token).exp * 1000) });
  return token;
}

/** The signed-in user of a token, or null. Used by the API and the live connection, so both end at the same moment. */
export async function userFromToken(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  if (typeof payload.sid !== 'string') return null; // issued before sessions were recorded
  const [user, session] = await Promise.all([User.findById(payload.sub), Session.findById(payload.sid).lean()]);
  if (!user || !user.isActive || user.tokenVersion !== payload.tv) return null;
  if (!session || !session.userId.equals(user._id) || session.expiresAt <= new Date()) return null;
  return { user, sid: payload.sid };
}

/** Ends the session a token belongs to. Returns its id, or null when the token was not a valid one. */
export async function endSession(token) {
  const found = await userFromToken(token);
  if (found) await Session.deleteOne({ _id: found.sid });
  return found?.sid ?? null;
}

export async function endAllSessions(user) {
  const ids = (await Session.find({ userId: user._id }, { _id: 1 }).lean()).map((s) => s._id);
  await Session.deleteMany({ userId: user._id });
  return ids;
}

export async function registerUser({ name, email, password }) {
  const exists = await User.exists({ email });
  if (exists) throw ApiError.conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });
  return user;
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.isActive) throw ApiError.unauthorized('Invalid email or password');

  user.lastLoginAt = new Date();
  await user.save();
  return user;
}
