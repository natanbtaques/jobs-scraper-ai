import { del, list, put } from "@vercel/blob";
import type { JobsDatabase, StoredJob, PostsDatabase, StoredPost } from "./types.js";

const MAX_JOBS = 1000;
// Only used to skip posts already notified; hourly runs fetch ~4 posts, so 500 covers months
const MAX_POSTS = 500;
const STORED_POST_CONTENT_CHARS = 500;

const JOBS_SNAPSHOT_PREFIX = "state/jobs/";
const POSTS_SNAPSHOT_PREFIX = "state/posts/";
const LEGACY_JOBS_KEY = "jobs.json";
const LEGACY_POSTS_KEY = "posts.json";
const SNAPSHOTS_TO_KEEP = 3;

// Overwriting one blob path does not work: the public URL is CDN-cached with stale-while-revalidate and the
// query string is ignored, so every read returned the version BEFORE the latest and each save erased the
// previous run (Nov/2026: half of the hourly runs vanished). Each save writes a new immutable path instead;
// list() is an API call (not cached), so it always finds the newest snapshot, whose URL was never cached.
async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  // Throwing instead of returning an empty database: an empty read followed by a save would wipe history
  if (!response.ok) throw new Error(`Failed to read blob ${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function loadLatestSnapshot<T>(prefix: string, legacyKey: string, empty: () => T): Promise<T> {
  const { blobs } = await list({ prefix });
  if (blobs.length > 0) {
    const latest = blobs.reduce((a, b) => (new Date(b.uploadedAt) > new Date(a.uploadedAt) ? b : a));
    return readJson<T>(latest.url);
  }

  const legacy = await list({ prefix: legacyKey, limit: 1 });
  if (legacy.blobs.length > 0) return readJson<T>(legacy.blobs[0].url);
  return empty();
}

async function saveSnapshot(prefix: string, data: unknown): Promise<void> {
  await put(`${prefix}${Date.now()}.json`, JSON.stringify(data), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
  });

  const { blobs } = await list({ prefix });
  const stale = blobs
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
    .slice(SNAPSHOTS_TO_KEEP)
    .map((b) => b.url);
  if (stale.length > 0) await del(stale);
}

function emptyDatabase(): JobsDatabase {
  return { lastUpdated: new Date().toISOString(), totalJobs: 0, jobs: [] };
}

export async function loadJobs(): Promise<JobsDatabase> {
  return loadLatestSnapshot(JOBS_SNAPSHOT_PREFIX, LEGACY_JOBS_KEY, emptyDatabase);
}

export async function saveJobs(db: JobsDatabase): Promise<void> {
  await saveSnapshot(JOBS_SNAPSHOT_PREFIX, db);
}

export function mergeJobs(
  existing: StoredJob[],
  incoming: StoredJob[]
): { merged: StoredJob[]; newJobs: StoredJob[] } {
  const existingIds = new Set(existing.map((j) => j.id));
  const notSeenById = incoming.filter((j) => !existingIds.has(j.id));

  // Dedup within incoming batch by title+company — keep the one with most applicants
  const titleCompanyMap = new Map<string, StoredJob>();
  for (const job of notSeenById) {
    const key = `${job.title.toLowerCase()}|${job.company.toLowerCase()}`;
    const prev = titleCompanyMap.get(key);
    const jobApplicants = parseInt(job.applicants ?? "0", 10) || 0;
    const prevApplicants = parseInt(prev?.applicants ?? "0", 10) || 0;
    if (!prev || jobApplicants > prevApplicants) {
      titleCompanyMap.set(key, job);
    }
  }

  // Also skip duplicates already in existing by title+company
  const existingTitleCompany = new Set(
    existing.map((j) => `${j.title.toLowerCase()}|${j.company.toLowerCase()}`)
  );
  const newJobs = Array.from(titleCompanyMap.values()).filter(
    (j) => !existingTitleCompany.has(`${j.title.toLowerCase()}|${j.company.toLowerCase()}`)
  );

  const merged = [...newJobs, ...existing]
    .sort((a, b) => new Date(b.scrapedAt).getTime() - new Date(a.scrapedAt).getTime())
    .slice(0, MAX_JOBS);

  return { merged, newJobs };
}

function emptyPostsDatabase(): PostsDatabase {
  return { lastUpdated: new Date().toISOString(), totalPosts: 0, posts: [] };
}

export async function loadPosts(): Promise<PostsDatabase> {
  return loadLatestSnapshot(POSTS_SNAPSHOT_PREFIX, LEGACY_POSTS_KEY, emptyPostsDatabase);
}

export async function savePosts(db: PostsDatabase): Promise<void> {
  await saveSnapshot(POSTS_SNAPSHOT_PREFIX, db);
}

export function mergePosts(
  existing: StoredPost[],
  incoming: StoredPost[]
): { merged: StoredPost[]; newPosts: StoredPost[] } {
  const seenIds = new Set(existing.map((p) => p.id));
  const newPosts: StoredPost[] = [];
  for (const post of incoming) {
    if (seenIds.has(post.id)) continue;
    seenIds.add(post.id);
    newPosts.push(post);
  }

  const trimmed = newPosts.map((p) => ({ ...p, content: p.content.slice(0, STORED_POST_CONTENT_CHARS) }));
  const merged = [...trimmed, ...existing]
    .sort((a, b) => new Date(b.scrapedAt).getTime() - new Date(a.scrapedAt).getTime())
    .slice(0, MAX_POSTS);

  return { merged, newPosts };
}
