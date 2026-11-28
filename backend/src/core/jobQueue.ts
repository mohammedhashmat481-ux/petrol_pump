export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface BackgroundJobRecord {
  id: string;
  jobKey: string;
  name: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
}

interface QueuedJob {
  record: BackgroundJobRecord;
  handler: () => Promise<void>;
}

const MAX_CONCURRENCY = 2;
const MAX_HISTORY = 100;

class BackgroundJobQueue {
  private queue: QueuedJob[] = [];
  private activeCount = 0;
  private activeKeys = new Set<string>();
  private history: BackgroundJobRecord[] = [];

  /**
   * Enqueues a job with duplicate-execution protection by `jobKey`.
   * If a job with the same `jobKey` is already queued or running, returns the existing record.
   */
  enqueue(
    jobKey: string,
    name: string,
    handler: () => Promise<void>,
    maxAttempts = 3
  ): BackgroundJobRecord {
    if (this.activeKeys.has(jobKey)) {
      const existing =
        this.queue.find((q) => q.record.jobKey === jobKey)?.record ||
        this.history.find((h) => h.jobKey === jobKey && h.status === 'RUNNING');
      if (existing) return existing;
    }

    const record: BackgroundJobRecord = {
      id: `${jobKey}-${Date.now()}`,
      jobKey,
      name,
      status: 'QUEUED',
      attempts: 0,
      maxAttempts,
      createdAt: new Date()
    };

    this.activeKeys.add(jobKey);
    this.queue.push({ record, handler });
    this.history.unshift(record);
    if (this.history.length > MAX_HISTORY) {
      this.history.length = MAX_HISTORY;
    }

    this.processNext();
    return record;
  }

  getStatus(): { activeCount: number; queuedCount: number; recentJobs: BackgroundJobRecord[] } {
    return {
      activeCount: this.activeCount,
      queuedCount: this.queue.length,
      recentJobs: this.history.slice(0, 30)
    };
  }

  private processNext() {
    if (this.activeCount >= MAX_CONCURRENCY || this.queue.length === 0) {
      return;
    }

    const next = this.queue.shift();
    if (!next) return;

    this.activeCount += 1;
    next.record.status = 'RUNNING';
    next.record.startedAt = new Date();

    this.runWithRetry(next).finally(() => {
      this.activeCount -= 1;
      this.activeKeys.delete(next.record.jobKey);
      this.processNext();
    });
  }

  private async runWithRetry(item: QueuedJob): Promise<void> {
    while (item.record.attempts < item.record.maxAttempts) {
      item.record.attempts += 1;
      try {
        await item.handler();
        item.record.status = 'COMPLETED';
        item.record.completedAt = new Date();
        return;
      } catch (err: any) {
        item.record.lastError = err?.message || String(err);
        console.error(
          `[JobQueue] Job "${item.record.name}" (${item.record.jobKey}) attempt ${item.record.attempts}/${item.record.maxAttempts} failed:`,
          item.record.lastError
        );
        if (item.record.attempts < item.record.maxAttempts) {
          const backoffMs = 500 * Math.pow(2, item.record.attempts - 1);
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }
    }
    item.record.status = 'FAILED';
    item.record.completedAt = new Date();
  }
}

export const jobQueue = new BackgroundJobQueue();
