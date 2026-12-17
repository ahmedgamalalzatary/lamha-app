/** Background jobs (worker plan): the states a job moves through. */
export const JOB_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** A job as the dashboard shows it: counts and its last error. */
export interface JobProgress {
  id: number;
  type: string;
  status: JobStatus;
  total: number;
  done: number;
  error: string | null;
}
