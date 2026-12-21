import {
  type CreateExecutionBody,
  type ExecutionJobDto,
  type LanguageLimitsDto,
  isTerminalExecutionStatus,
  pathSafe,
  sanitizeExecutionOutput
} from '@codeorbit/shared';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import type { LanguagesService } from '../languages/index.js';
import type { ExecutionGuardStore } from './executionGuard.js';
import type { ExecutionJobDoc } from './model.js';
import type { ExecutionsRepository } from './repository.js';
import type { RunnerClient } from './runnerClient.js';

export interface ExecutionProjectBridge {
  assertReadableProject(userId: string, projectId: string): Promise<void>;
}

export interface ExecutionFilesBridge {
  getProjectFilesForExportInternal(
    projectId: string
  ): Promise<Array<{ path: string; content: string; size: number }>>;
}

export interface ExecutionSocketEvent {
  type: 'queued' | 'running' | 'completed' | 'cancelled';
  job: ExecutionJobDto;
}

export type ExecutionEventEmitter = (event: ExecutionSocketEvent) => void;

const HEARTBEAT_INTERVAL_MS = 5000;

function toExecutionDto(doc: ExecutionJobDoc): ExecutionJobDto {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    language: doc.language,
    entryFile: doc.entryFile,
    status: doc.status,
    verdict: doc.verdict,
    stdout: doc.stdout,
    stderr: doc.stderr,
    outputTruncated: doc.outputTruncated,
    exitCode: doc.exitCode,
    metrics: {
      compileMs: doc.metrics.compileMs,
      runMs: doc.metrics.runMs,
      containerStartMs: doc.metrics.containerStartMs,
      memoryKb: doc.metrics.memoryKb
    },
    queuedAt: doc.queuedAt.toISOString(),
    startedAt: doc.startedAt ? doc.startedAt.toISOString() : null,
    finishedAt: doc.finishedAt ? doc.finishedAt.toISOString() : null
  };
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class ExecutionsService {
  private readonly activeDispatches = new Map<string, Promise<void>>();
  private readonly abortControllers = new Map<string, AbortController>();
  private eventEmitter: ExecutionEventEmitter | null;

  constructor(
    private readonly repo: ExecutionsRepository,
    private readonly languagesService: LanguagesService,
    private readonly projectBridge: ExecutionProjectBridge,
    private readonly filesBridge: ExecutionFilesBridge,
    private readonly runnerClient: RunnerClient,
    private readonly guardStore: ExecutionGuardStore,
    private readonly limits: AppLimits,
    private readonly featureExecutionEnabled: boolean,
    eventEmitter: ExecutionEventEmitter | null = null
  ) {
    this.eventEmitter = eventEmitter;
  }

  setEventEmitter(emitter: ExecutionEventEmitter | null): void {
    this.eventEmitter = emitter;
  }

  private emit(type: ExecutionSocketEvent['type'], doc: ExecutionJobDoc): void {
    if (!this.eventEmitter) return;
    this.eventEmitter({ type, job: toExecutionDto(doc) });
  }

  async createExecution(
    userId: string,
    input: CreateExecutionBody,
    rawIdempotencyKey: string | undefined
  ): Promise<{ job: ExecutionJobDto; deduplicated: boolean }> {
    if (!this.featureExecutionEnabled) {
      throw new AppError('RUNNER_UNAVAILABLE', 'Code execution feature is disabled');
    }

    const idempotencyKey = (rawIdempotencyKey ?? '').trim();
    if (!idempotencyKey || idempotencyKey.length > 128) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Idempotency-Key header (1-128 characters) is required'
      );
    }

    // Deduplicate identical retries / double-clicks before charging quota (EC-014)
    const existing = await this.repo.findByIdempotencyKey(userId, idempotencyKey);
    if (existing) {
      return { job: toExecutionDto(existing), deduplicated: true };
    }

    // Verify language is enabled AND runtime verified (AH-04 / EC-016)
    const language = await this.languagesService.assertLanguageAvailable(input.language);

    // Verify caller owns the target project (EC-008 -> 404)
    await this.projectBridge.assertReadableProject(userId, input.projectId);

    const projectFiles = await this.filesBridge.getProjectFilesForExportInternal(input.projectId);
    if (projectFiles.length === 0) {
      throw new AppError('NO_ENTRYPOINT', 'Project has no runnable files');
    }

    for (const file of projectFiles) {
      if (file.content.includes('\0')) {
        throw new AppError(
          'UNSUPPORTED_FILE_TYPE',
          `File "${file.path}" contains binary or NUL-byte content and cannot be executed`
        );
      }
    }

    // Entrypoint selection (EC-097)
    let resolvedEntryFile: string;
    if (input.entryFile) {
      const safe = pathSafe(input.entryFile);
      if (!safe.ok) {
        throw new AppError('INVALID_PATH', safe.reason);
      }
      const match = projectFiles.find((f) => f.path.toLowerCase() === safe.folded);
      if (!match) {
        throw new AppError(
          'NO_ENTRYPOINT',
          `Entry file "${safe.normalized}" was not found in project`
        );
      }
      resolvedEntryFile = match.path;
    } else if (projectFiles.length === 1) {
      resolvedEntryFile = projectFiles[0]!.path;
    } else {
      throw new AppError(
        'NO_ENTRYPOINT',
        'Multi-file project requires an explicit entryFile parameter'
      );
    }

    const effectiveLimits: LanguageLimitsDto = {
      timeoutSec: Math.min(language.limits.timeoutSec, this.limits.execTimeoutSec),
      memoryMb: language.limits.memoryMb,
      outputKb: Math.min(language.limits.outputKb, this.limits.outputKb),
      pidsLimit: language.limits.pidsLimit,
      cpus: language.limits.cpus
    };

    const lockTtlSec = Math.max(60, effectiveLimits.timeoutSec * 4);
    const slotAcquired = await this.guardStore.acquireConcurrencySlot(
      userId,
      this.limits.concurrentExecPerUser,
      lockTtlSec
    );
    if (!slotAcquired) {
      throw new AppError(
        'RATE_LIMITED',
        `Maximum of ${this.limits.concurrentExecPerUser} concurrent execution(s) already active`
      );
    }

    let jobDoc: ExecutionJobDoc;
    try {
      const quota = await this.guardStore.consumeDailyQuota(userId, this.limits.dailyExecutions);
      if (!quota.allowed) {
        throw new AppError(
          'DAILY_LIMIT_REACHED',
          `Daily execution quota (${this.limits.dailyExecutions}) reached`
        );
      }

      jobDoc = await this.repo.createJob({
        userId,
        projectId: input.projectId,
        language: input.language,
        entryFile: resolvedEntryFile,
        stdin: input.stdin,
        idempotencyKey
      });
    } catch (err) {
      await this.guardStore.releaseConcurrencySlot(userId);
      if (isMongoDuplicateKeyError(err)) {
        const raced = await this.repo.findByIdempotencyKey(userId, idempotencyKey);
        if (raced) {
          return { job: toExecutionDto(raced), deduplicated: true };
        }
      }
      throw err;
    }

    this.emit('queued', jobDoc);

    const jobId = jobDoc._id.toString();
    const dispatchPromise = this.dispatchJob(
      jobDoc,
      userId,
      projectFiles.map((f) => ({ path: f.path, content: f.content })),
      effectiveLimits
    );
    this.activeDispatches.set(jobId, dispatchPromise);

    return { job: toExecutionDto(jobDoc), deduplicated: false };
  }

  private async dispatchJob(
    initialJob: ExecutionJobDoc,
    userId: string,
    files: Array<{ path: string; content: string }>,
    limits: LanguageLimitsDto
  ): Promise<void> {
    const jobId = initialJob._id.toString();
    const abortController = new AbortController();
    this.abortControllers.set(jobId, abortController);
    let heartbeatTimer: NodeJS.Timeout | null = null;

    try {
      const startedAt = new Date();
      const runningJob = await this.repo.transitionStatus(jobId, ['queued'], {
        status: 'running',
        startedAt,
        lastHeartbeatAt: startedAt
      });

      if (!runningJob) {
        // Cancelled before dispatch started
        return;
      }

      this.emit('running', runningJob);

      heartbeatTimer = setInterval(() => {
        void this.repo.updateHeartbeat(jobId, new Date());
      }, HEARTBEAT_INTERVAL_MS);
      heartbeatTimer.unref();

      const runnerResult = await this.runnerClient.execute(
        {
          jobId,
          language: initialJob.language,
          entryFile: initialJob.entryFile,
          files,
          stdin: initialJob.stdin,
          limits
        },
        abortController.signal
      );

      const maxBytes = limits.outputKb * 1024;
      const outClean = sanitizeExecutionOutput(runnerResult.stdout, maxBytes);
      const errClean = sanitizeExecutionOutput(runnerResult.stderr, maxBytes);
      const finishedAt = new Date();

      const completed = await this.repo.transitionStatus(jobId, ['running'], {
        status: runnerResult.status,
        verdict: runnerResult.verdict,
        stdout: outClean.text,
        stderr: errClean.text,
        outputTruncated: runnerResult.outputTruncated || outClean.truncated || errClean.truncated,
        exitCode: runnerResult.exitCode,
        metrics: runnerResult.metrics,
        finishedAt,
        lastHeartbeatAt: finishedAt
      });

      if (completed) {
        this.emit('completed', completed);
      }
    } catch (err) {
      if (abortController.signal.aborted) {
        return;
      }
      const message =
        err instanceof AppError ? err.message : 'Execution runner encountered an internal error';
      const cleaned = sanitizeExecutionOutput(message, limits.outputKb * 1024);
      const finishedAt = new Date();
      const errored = await this.repo.transitionStatus(jobId, ['queued', 'running'], {
        status: 'error',
        verdict: 'INTERNAL_EXECUTION_ERROR',
        stderr: cleaned.text,
        outputTruncated: cleaned.truncated,
        exitCode: null,
        finishedAt,
        lastHeartbeatAt: finishedAt
      });
      if (errored) {
        this.emit('completed', errored);
      }
    } finally {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
      }
      this.abortControllers.delete(jobId);
      this.activeDispatches.delete(jobId);
      await this.guardStore.releaseConcurrencySlot(userId);
    }
  }

  async getExecution(userId: string, executionId: string): Promise<ExecutionJobDto> {
    const job = await this.repo.findOwnedById(userId, executionId);
    if (!job) {
      throw new AppError('NOT_FOUND');
    }
    return toExecutionDto(job);
  }

  async listExecutions(
    userId: string,
    query: { projectId?: string; limit: number; cursor?: string }
  ): Promise<{ executions: ExecutionJobDto[]; nextCursor: string | null }> {
    const result = await this.repo.listByUser(userId, query);
    return {
      executions: result.items.map(toExecutionDto),
      nextCursor: result.nextCursor
    };
  }

  async getQueueStatus(): Promise<{
    queued: number;
    running: number;
    featureEnabled: boolean;
  }> {
    const depth = await this.repo.countQueueDepth();
    return {
      queued: depth.queued,
      running: depth.running,
      featureEnabled: this.featureExecutionEnabled
    };
  }

  async cancelExecution(userId: string, executionId: string): Promise<ExecutionJobDto> {
    const job = await this.repo.findOwnedById(userId, executionId);
    if (!job) {
      throw new AppError('NOT_FOUND');
    }
    if (isTerminalExecutionStatus(job.status)) {
      throw new AppError('ALREADY_FINISHED', 'Execution job has already completed');
    }

    const cancelled = await this.repo.transitionStatus(executionId, ['queued', 'running'], {
      status: 'cancelled',
      verdict: null,
      finishedAt: new Date()
    });

    if (!cancelled) {
      throw new AppError('ALREADY_FINISHED', 'Execution job finished before cancel took effect');
    }

    const controller = this.abortControllers.get(executionId);
    if (controller) {
      controller.abort();
    }

    // Best-effort remote runner cancel (container may already be exiting)
    await this.runnerClient.cancel(executionId);
    this.emit('cancelled', cancelled);
    return toExecutionDto(cancelled);
  }

  /**
   * Reaps running jobs whose worker heartbeat expired (EC-015).
   */
  async reapStuckJobs(maxAgeMs = 60_000): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeMs);
    const stuck = await this.repo.findStuckRunningJobs(cutoff);
    let reaped = 0;

    for (const job of stuck) {
      const now = new Date();
      const updated = await this.repo.transitionStatus(job._id.toString(), ['running'], {
        status: 'error',
        verdict: 'INTERNAL_EXECUTION_ERROR',
        stderr: 'Execution lost worker heartbeat and was marked failed.',
        finishedAt: now,
        lastHeartbeatAt: now
      });
      if (updated) {
        reaped += 1;
        await this.guardStore.releaseConcurrencySlot(job.userId.toString());
        this.emit('completed', updated);
      }
    }

    return reaped;
  }

  async isJobOwnedByUser(userId: string, executionId: string): Promise<boolean> {
    const job = await this.repo.findOwnedById(userId, executionId);
    return job !== null;
  }

  async waitForJob(executionId: string): Promise<void> {
    const pending = this.activeDispatches.get(executionId);
    if (pending) {
      await pending;
    }
  }

  async drainActiveJobs(): Promise<void> {
    await Promise.allSettled([...this.activeDispatches.values()]);
  }

  /**
   * Cancels every queued/running job owned by a user (used on admin suspend EC-024 & account delete EC-025).
   */
  async cancelAllActiveForUser(userId: string): Promise<number> {
    const active = await this.repo.findActiveByUser(userId);
    let cancelledCount = 0;
    for (const job of active) {
      const id = job._id.toString();
      const updated = await this.repo.transitionStatus(id, ['queued', 'running'], {
        status: 'cancelled',
        verdict: null,
        finishedAt: new Date()
      });
      if (updated) {
        cancelledCount += 1;
        this.abortControllers.get(id)?.abort();
        await this.runnerClient.cancel(id);
        this.emit('cancelled', updated);
      }
    }
    if (cancelledCount > 0) {
      await this.guardStore.releaseConcurrencySlot(userId);
    }
    return cancelledCount;
  }

  async getQueueOverview() {
    return this.repo.getQueueOverview();
  }

  async purgeUserExecutions(userId: string): Promise<number> {
    await this.cancelAllActiveForUser(userId);
    return this.repo.purgeByUser(userId);
  }
}
