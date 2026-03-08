import { loadJobs } from "../lib/storage.js";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.toLowerCase() ?? "";
  const limit = Math.min(Number(url.searchParams.get("limit") ?? "50"), 100);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? "0"), 0);

  const db = await loadJobs();

  let filtered = db.jobs;
  if (query) {
    filtered = db.jobs.filter(
      (job) =>
        job.title.toLowerCase().includes(query) ||
        job.company.toLowerCase().includes(query) ||
        job.location.toLowerCase().includes(query) ||
        job.description.toLowerCase().includes(query)
    );
  }

  const paged = filtered.slice(offset, offset + limit);

  return Response.json(
    {
      total: filtered.length,
      limit,
      offset,
      count: paged.length,
      lastUpdated: db.lastUpdated,
      jobs: paged,
    },
    {
      headers: {
        "Cache-Control": "s-maxage=300, stale-while-revalidate=600",
      },
    }
  );
}
