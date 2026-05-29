import { randomUUID } from 'crypto';

const jobs = new Map();

export function createJob(type, initialResult = null) {
  const job = {
    id: randomUUID(),
    type,
    status: 'pending',
    progress: 0,
    result: initialResult,
    error: null,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  jobs.set(job.id, job);
  return job;
}

export function updateJob(id, patch) {
  const job = jobs.get(id);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: Date.now() });
  jobs.set(id, job);
  return job;
}

export function getJob(id) {
  return jobs.get(id) || null;
}

export function listJobs() {
  return Array.from(jobs.values());
}
