export interface StoredJob {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  salary: string;
  description: string;
  postedAt: string;
  applicants: string;
  scrapedAt: string;
  searchQuery: string;
}

export interface JobsDatabase {
  lastUpdated: string;
  totalJobs: number;
  jobs: StoredJob[];
}

export interface StoredPost {
  id: string;
  url: string;
  authorName: string;
  authorHeadline: string;
  content: string;
  postedAt: string;
  scrapedAt: string;
}

export interface PostsDatabase {
  lastUpdated: string;
  totalPosts: number;
  posts: StoredPost[];
}

export interface PostAnalysis {
  isJobPost: boolean;
  matchesProfile: boolean;
  role: string;
  seniority: string;
  workModel: string;
  stack: string;
  summary: string;
}

export type PostAction = "seen" | "applied" | "skip" | "reset";

export interface TelegramInlineButton {
  text: string;
  callback_data: string;
}

export interface TelegramInlineKeyboard {
  inline_keyboard: TelegramInlineButton[][];
}

export interface TelegramCallbackQuery {
  id: string;
  from: { id: number };
  data?: string;
  message?: { message_id: number; chat: { id: number } };
}

export type JobTrack = "frontend" | "backend" | "fullstack";

export interface KeywordMatch {
  keyword: string;
  location: "title" | "description";
  weight: number;
  track: "frontend" | "backend";
}

export interface ScoredJob extends StoredJob {
  score: number;
  frontendScore: number;
  backendScore: number;
  track: JobTrack;
  matchedKeywords: KeywordMatch[];
}

export interface AIAnalysis {
  companySummary: string;
  roleSummary: string;
  fitAnalysis: string;
  flags: string;
  raw: string;
}

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbed {
  title: string;
  url?: string;
  description?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  footer?: { text: string };
  timestamp?: string;
}

export interface DiscordWebhookPayload {
  content?: string;
  embeds?: DiscordEmbed[];
}
