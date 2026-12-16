import mongoose from 'mongoose';

/** The answer options of the Investor Profile page. The scoring points live in services/investor.service.js. */
export const OPTIONS = {
  goal: ['growth', 'income', 'preserve', 'balanced'],
  horizon: ['under3', '3to5', '5to10', 'over10'],
  emergencyFund: ['none', 'partly', 'full'],
  incomeStability: ['uncertain', 'variable', 'stable'],
  savingsShare: ['most', 'half', 'small'],
  dropReaction: ['sellAll', 'sellSome', 'wait', 'buyMore'],
  lossTolerance: ['10', '20', '35', '50'],
  experience: ['none', 'some', 'experienced'],
  esgImportance: ['low', 'medium', 'high'],
  esgFocus: ['balanced', 'environment', 'social', 'governance'],
  minEsg: ['none', 'average', 'strong'],
};

const choice = (k) => ({ type: String, enum: OPTIONS[k], required: true });

/** One investor profile per user (Module 8). Node-owned user data; the ML service never stores it. */
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    ...Object.fromEntries(Object.keys(OPTIONS).map((k) => [k, choice(k)])),
    amount: { type: Number, min: 100, max: 1e10, default: null },
    preferredSectors: { type: [String], default: [] },
    avoidedSectors: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false },
);

export const InvestorProfile = mongoose.models.InvestorProfile || mongoose.model('InvestorProfile', schema);
