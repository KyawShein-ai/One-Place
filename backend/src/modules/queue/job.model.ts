import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const JOB_TYPES = ['MATCH_PRODUCT', 'MATCH_ALERT', 'WATCH_PRODUCT', 'SEND_PUSH'] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_STATUSES = ['pending', 'processing', 'completed', 'failed', 'dead'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

const queueJobSchema = new Schema(
  {
    type: { type: String, enum: JOB_TYPES, required: true, index: true },
    status: { type: String, enum: JOB_STATUSES, default: 'pending', index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 200 },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1 },
    nextAttemptAt: { type: Date, default: Date.now, index: true },
    lockedAt: { type: Date },
    lockedBy: { type: String, trim: true, maxlength: 120 },
    lastError: { type: String, trim: true, maxlength: 2000 },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

queueJobSchema.index({ dedupeKey: 1 }, { unique: true });
queueJobSchema.index(
  { status: 1, nextAttemptAt: 1, createdAt: 1 },
  { name: 'status_1_nextAttemptAt_1_createdAt_1' },
);
queueJobSchema.index(
  { completedAt: 1 },
  {
    name: 'completedAt_1_completed_ttl',
    expireAfterSeconds: 60 * 60 * 24 * 14,
    partialFilterExpression: { status: 'completed' },
  },
);

export type QueueJobDocument = HydratedDocument<InferSchemaType<typeof queueJobSchema>>;

export const QueueJobModel = model('QueueJob', queueJobSchema);
