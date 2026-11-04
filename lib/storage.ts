import { list, put } from "@vercel/blob";
import type { JobsDatabase, StoredJob, PostsDatabase, StoredPost } from "./types.js";

const BLOB_KEY = "jobs.json";
const MAX_JOBS = 1000;
const POSTS_BLOB_KEY = "posts.json";
// Only used to skip posts already notified; hourly runs fetch ~4 posts, so 500 covers months
const MAX_POSTS = 500;
const STORED_POST_CONTENT_CHARS = 500;

function emptyDatabase(): JobsDatabase {
  return { lastUpdated: new Date().toISOString(), totalJobs: 0, jobs: [] };
}

// The public blob URL is served through a CDN that can return the previous version after an overwrite.
// A stale read followed by a save silently drops whatever the last run stored, so bypass the cache.
// A failed read throws instead of returning an empty database, which would wipe the file on the next save.
async function readBlobJson<T>(url: string): Promise<T> {
  const response = await fetch(`${url}?v=${Date.now()}`, { headers: { "Cache-Control": "no-cache" } });
  if (!response.ok) throw new Error(`Failed to read blob ${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

export async function loadJobs(): Promise<JobsDatabase> {
  const { blobs } = await list({ prefix: BLOB_KEY, limit: 1 });
  if (blobs.length === 0) return emptyDatabase();
  return readBlobJson<JobsDatabase>(blobs[0].url);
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
  const { blobs } = await list({ prefix: POSTS_BLOB_KEY, limit: 1 });
  if (blobs.length === 0) return emptyPostsDatabase();
  return readBlobJson<PostsDatabase>(blobs[0].url);
}

export async function savePosts(db: PostsDatabase): Promise<void> {
  await put(POSTS_BLOB_KEY, JSON.stringify(db), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
  });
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
