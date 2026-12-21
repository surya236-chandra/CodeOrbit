import type { ExecutionJobStatus, MvpLanguageId, Verdict } from '@codeorbit/shared';
import { Types } from 'mongoose';
import { type ExecutionJobDoc, ExecutionJobModel } from './model.js';

export interface CreateExecutionJobInput {
  userId: string;
  projectId: string;
  language: MvpLanguageId;
  entryFile: string;
  stdin: string;
  idempotencyKey: string;
}

export interface ExecutionHistoryFilter {
  projectId?: string;
  limit: number;
  cursor?: string;
}

export interface ExecutionTransitionUpdate {
  status: ExecutionJobStatus;
  verdict?: Verdict | null;
  stdout?: string;
  stderr?: string;
  outputTruncated?: boolean;
  exitCode?: number | null;
  metrics?: {
    compileMs: number;
    runMs: number;
    containerStartMs: number;
    memoryKb: number;
  };
  startedAt?: Date | null;
  finishedAt?: Date | null;
  lastHeartbeatAt?: Date | null;
}

export class ExecutionsRepository {
  async createJob(input: CreateExecutionJobInput): Promise<ExecutionJobDoc> {
    return ExecutionJobModel.create({
      userId: new Types.ObjectId(input.userId),
      projectId: new Types.ObjectId(input.projectId),
      language: input.language,
      entryFile: input.entryFile,
      stdin: input.stdin,
      status: 'queued',
      verdict: null,
      stdout: '',
      stderr: '',
      outputTruncated: false,
      exitCode: null,
      metrics: {
        compileMs: 0,
        runMs: 0,
        containerStartMs: 0,
        memoryKb: 0
      },
      idempotencyKey: input.idempotencyKey,
      queuedAt: new Date(),
      startedAt: null,
      finishedAt: null,
      lastHeartbeatAt: null
    });
  }

  async findByIdempotencyKey(
    userId: string,
    idempotencyKey: string
  ): Promise<ExecutionJobDoc | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return ExecutionJobModel.findOne({
      userId: new Types.ObjectId(userId),
      idempotencyKey
    }).exec();
  }

  async findOwnedById(userId: string, executionId: string): Promise<ExecutionJobDoc | null> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(executionId)) {
      return null;
    }
    return ExecutionJobModel.findOne({
      _id: new Types.ObjectId(executionId),
      userId: new Types.ObjectId(userId)
    }).exec();
  }

  async listByUser(
    userId: string,
    filter: ExecutionHistoryFilter
  ): Promise<{ items: ExecutionJobDoc[]; nextCursor: string | null }> {
    if (!Types.ObjectId.isValid(userId)) {
      return { items: [], nextCursor: null };
    }

    const query: Record<string, unknown> = {
      userId: new Types.ObjectId(userId)
    };
    if (filter.projectId && Types.ObjectId.isValid(filter.projectId)) {
      query.projectId = new Types.ObjectId(filter.projectId);
    }
    if (filter.cursor && Types.ObjectId.isValid(filter.cursor)) {
      query._id = { $lt: new Types.ObjectId(filter.cursor) };
    }

    const docs = await ExecutionJobModel.find(query)
      .sort({ _id: -1 })
      .limit(filter.limit + 1)
      .exec();

    const hasMore = docs.length > filter.limit;
    const items = hasMore ? docs.slice(0, filter.limit) : docs;
    const lastItem = items[items.length - 1];
    const nextCursor = hasMore && lastItem ? lastItem._id.toString() : null;

    return { items, nextCursor };
  }

  async transitionStatus(
    executionId: string,
    expectedStatuses: readonly ExecutionJobStatus[],
    update: ExecutionTransitionUpdate
  ): Promise<ExecutionJobDoc | null> {
    if (!Types.ObjectId.isValid(executionId)) return null;
    return ExecutionJobModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(executionId),
        status: { $in: [...expectedStatuses] }
      },
      { $set: update },
      { returnDocument: 'after' }
    ).exec();
  }

  async updateHeartbeat(executionId: string, at: Date): Promise<void> {
    if (!Types.ObjectId.isValid(executionId)) return;
    await ExecutionJobModel.updateOne(
      { _id: new Types.ObjectId(executionId), status: 'running' },
      { $set: { lastHeartbeatAt: at } }
    ).exec();
  }

  async findStuckRunningJobs(cutoffDate: Date): Promise<ExecutionJobDoc[]> {
    return ExecutionJobModel.find({
      status: 'running',
      $or: [
        { lastHeartbeatAt: { $lt: cutoffDate } },
        { lastHeartbeatAt: null, startedAt: { $lt: cutoffDate } }
      ]
    }).exec();
  }

  async countQueueDepth(): Promise<{ queued: number; running: number }> {
    const [queued, running] = await Promise.all([
      ExecutionJobModel.countDocuments({ status: 'queued' }).exec(),
      ExecutionJobModel.countDocuments({ status: 'running' }).exec()
    ]);
    return { queued, running };
  }

  async findActiveByUser(userId: string): Promise<ExecutionJobDoc[]> {
    if (!Types.ObjectId.isValid(userId)) return [];
    return ExecutionJobModel.find({
      userId: new Types.ObjectId(userId),
      status: { $in: ['queued', 'running'] }
    }).exec();
  }

  async getQueueOverview(): Promise<{
    queued: number;
    running: number;
    failedLast24h: number;
    totalLast24h: number;
  }> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [queued, running, failedLast24h, totalLast24h] = await Promise.all([
      ExecutionJobModel.countDocuments({ status: 'queued' }).exec(),
      ExecutionJobModel.countDocuments({ status: 'running' }).exec(),
      ExecutionJobModel.countDocuments({
        queuedAt: { $gte: since },
        status: { $in: ['error', 'failed', 'timeout', 'memory'] }
      }).exec(),
      ExecutionJobModel.countDocuments({ queuedAt: { $gte: since } }).exec()
    ]);
    return { queued, running, failedLast24h, totalLast24h };
  }

  async purgeByUser(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const res = await ExecutionJobModel.deleteMany({
      userId: new Types.ObjectId(userId)
    }).exec();
    return res.deletedCount ?? 0;
  }
}
