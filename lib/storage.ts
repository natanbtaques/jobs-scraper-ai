import { list, put } from "@vercel/blob";
import type { JobsDatabase, StoredJob } from "./types.js";

const BLOB_KEY = "jobs.json";
const MAX_JOBS = 1000;

function emptyDatabase(): JobsDatabase {
  return { lastUpdated: new Date().toISOString(), totalJobs: 0, jobs: [] };
}

export async function loadJobs(): Promise<JobsDatabase> {
  const { blobs } = await list({ prefix: BLOB_KEY, limit: 1 });
  if (blobs.length === 0) return emptyDatabase();

  const response = await fetch(blobs[0].url);
  if (!response.ok) return emptyDatabase();

  const data = (await response.json()) as JobsDatabase;
  return data;
}

export async function saveJobs(db: JobsDatabase): Promise<void> {
  const payload = JSON.stringify(db);
  await put(BLOB_KEY, payload, {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
  });
}

export function mergeJobs(
  existing: StoredJob[],
  incoming: StoredJob[]
): { merged: StoredJob[]; newJobs: StoredJob[] } {
  const existingIds = new Set(existing.map((j) => j.id));
  const newJobs = incoming.filter((j) => !existingIds.has(j.id));

  const merged = [...newJobs, ...existing]
    .sort((a, b) => new Date(b.scrapedAt).getTime() - new Date(a.scrapedAt).getTime())
    .slice(0, MAX_JOBS);

  return { merged, newJobs };
}
