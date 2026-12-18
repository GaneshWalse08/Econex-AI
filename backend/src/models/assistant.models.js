import mongoose from 'mongoose';

/**
 * Module 10: research assistant.
 *   reportpassages    WRITTEN by the ML service (src/ml/greenwashing/publish.py): BRSR passages with their search vectors
 *   assistantchats    a user's own questions and answers; only the owner can read or delete them
 *   assistantusages   requests sent to each AI provider per day, so the free limits survive a restart (no question text)
 */
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const ReportPassage = model('ReportPassage', new mongoose.Schema(
  { _id: String, symbol: String, fiscalYear: String, section: String, text: String, vec: Buffer },
  { autoCreate: false, autoIndex: false, strict: false, strictQuery: true, versionKey: false, collection: 'reportpassages' },
));

export const CHAT_MAX = 30;
export const MESSAGES_MAX = 60;

const chatSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, maxlength: 120 },
    /** [{ at, question, answer }] ; `answer` is the object the page shows (see assistant.service.js). */
    messages: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true, versionKey: false, minimize: false },
);
export const AssistantChat = model('AssistantChat', chatSchema);

export const AssistantUsage = model('AssistantUsage', new mongoose.Schema(
  { _id: String, used: { type: Number, default: 0 }, at: { type: Date, default: Date.now, expires: 40 * 24 * 3600 } },
  { versionKey: false },
));
