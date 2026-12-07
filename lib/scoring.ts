import type { StoredJob, ScoredJob, KeywordMatch, JobTrack } from "./types.js";

// Weight tiers: [titleWeight, descriptionWeight]
const TIER_MAIN: [number, number] = [20, 10]; // Natan's core stacks: React, Next.js, Node.js, Jest, TypeScript, JavaScript
const TIER1: [number, number] = [10, 5];
const TIER2: [number, number] = [6, 3];
const TIER3: [number, number] = [3, 1];

// Below this, jobs matched only incidental keywords (e.g. "SharePoint" + JavaScript scored 14)
const MIN_SCORE = 30;

interface KeywordDef {
  pattern: RegExp;
  label: string;
  weights: [number, number];
  track: "frontend" | "backend";
}

function kw(
  label: string,
  weights: [number, number],
  track: "frontend" | "backend",
  pattern?: RegExp
): KeywordDef {
  return {
    pattern: pattern ?? new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"),
    label,
    weights,
    track,
  };
}

// --- Frontend / Mobile keywords -----------------------------------------

const FRONTEND_KEYWORDS: KeywordDef[] = [
  // Tier 1 — role-defining (English)
  kw("frontend engineer", TIER1, "frontend", /\bfront[\s-]?end\s+engineer/i),
  kw("frontend developer", TIER1, "frontend", /\bfront[\s-]?end\s+developer/i),
  kw("React developer", TIER1, "frontend", /\breact\s+developer/i),
  kw("UI engineer", TIER1, "frontend", /\bui\s+engineer/i),
  kw("mobile developer", TIER1, "frontend", /\bmobile\s+developer/i),
  kw("mobile engineer", TIER1, "frontend", /\bmobile\s+engineer/i),
  kw("React Native", TIER1, "frontend", /\breact\s*native/i),
  kw("Flutter", TIER1, "frontend"),
  kw("iOS developer", TIER1, "frontend", /\bios\s+developer/i),
  kw("Android developer", TIER1, "frontend", /\bandroid\s+developer/i),
  kw("full stack", TIER1, "frontend", /\bfull[\s-]?stack/i),
  // Tier 1 — role-defining (Portuguese / Brazil)
  kw("desenvolvedor frontend", TIER1, "frontend", /\bdesenvolvedor\s+front[\s-]?end/i),
  kw("desenvolvedor mobile", TIER1, "frontend", /\bdesenvolvedor\s+mobile/i),
  kw("desenvolvedor fullstack", TIER1, "frontend", /\bdesenvolvedor\s+full[\s-]?stack/i),
  kw("desenvolvedor iOS", TIER1, "frontend", /\bdesenvolvedor\s+ios/i),
  kw("desenvolvedor Android", TIER1, "frontend", /\bdesenvolvedor\s+android/i),

  // Tier 2 — strong indicators, specific tools/frameworks
  kw("Next.js", TIER_MAIN, "frontend", /\bnext\.?js\b/i),
  kw("Angular", TIER1, "frontend"),
  kw("RxJS", TIER2, "frontend", /\brxjs\b/i),
  kw("NgRx", TIER2, "frontend", /\bngrx\b/i),
  kw("Angular Material", TIER2, "frontend", /\bangular\s+material\b/i),
  kw("Vue", TIER1, "frontend", /\bvue(\.?js)?\b/i),
  kw("Svelte", TIER2, "frontend"),
  kw("TypeScript", TIER_MAIN, "frontend"),
  kw("Tailwind", TIER2, "frontend", /\btailwind/i),
  kw("Styled Components", TIER2, "frontend", /\bstyled[\s-]?components/i),
  kw("Redux", TIER2, "frontend"),
  kw("Zustand", TIER2, "frontend"),
  kw("React Query", TIER2, "frontend", /\breact[\s-]?query/i),
  kw("Vite", TIER2, "frontend"),
  kw("Webpack", TIER2, "frontend"),
  kw("Storybook", TIER2, "frontend"),
  kw("Figma", TIER2, "frontend"),
  kw("Responsive Design", TIER2, "frontend", /\bresponsive\s+design/i),
  kw("Accessibility", TIER2, "frontend", /\baccessibility|a11y\b/i),
  kw("SSR", TIER2, "frontend", /\bssr\b/i),
  kw("SSG", TIER2, "frontend", /\bssg\b/i),
  kw("SPA", TIER2, "frontend", /\bspa\b/i),
  kw("Expo", TIER2, "frontend"),
  kw("SwiftUI", TIER2, "frontend"),
  kw("Jetpack Compose", TIER2, "frontend", /\bjetpack\s+compose/i),
  kw("Swift", TIER2, "frontend"),
  kw("Kotlin", TIER2, "frontend"),
  kw("App Store", TIER2, "frontend", /\bapp\s+store/i),
  kw("Google Play", TIER2, "frontend", /\bgoogle\s+play/i),
  kw("Web Components", TIER2, "frontend", /\bweb\s+components/i),

  // Tier 3 — supporting signals
  kw("HTML", TIER3, "frontend"),
  kw("CSS", TIER3, "frontend", /\bcss\b/i),
  kw("JavaScript", TIER_MAIN, "frontend"),
  kw("SASS", TIER3, "frontend", /\bsass\b/i),
  kw("SCSS", TIER3, "frontend", /\bscss\b/i),
  kw("LESS", TIER3, "frontend", /\bless\b/i),
  kw("Bootstrap", TIER3, "frontend"),
  kw("Material UI", TIER3, "frontend", /\bmaterial[\s-]?ui\b/i),
  kw("Chakra UI", TIER3, "frontend", /\bchakra[\s-]?ui\b/i),
  kw("shadcn", TIER3, "frontend", /\bshadcn/i),
  kw("Design System", TIER3, "frontend", /\bdesign\s+system/i),
  kw("UI/UX", TIER3, "frontend", /\bui\s*\/?\s*ux/i),
  kw("PWA", TIER3, "frontend", /\bpwa\b/i),
  kw("mobile app", TIER3, "frontend", /\bmobile\s+app/i),
];

// --- Backend keywords ---------------------------------------------------

const BACKEND_KEYWORDS: KeywordDef[] = [
  // Tier 1 — role-defining (English)
  kw("backend engineer", TIER1, "backend", /\bback[\s-]?end\s+engineer/i),
  kw("backend developer", TIER1, "backend", /\bback[\s-]?end\s+developer/i),
  kw("Node.js", TIER_MAIN, "backend", /\bnode\.?js\b/i),
  kw("API developer", TIER1, "backend", /\bapi\s+developer/i),
  kw("software engineer", TIER1, "backend", /\bsoftware\s+engineer/i),
  // Tier 1 — role-defining (Portuguese / Brazil)
  kw("desenvolvedor backend", TIER1, "backend", /\bdesenvolvedor\s+back[\s-]?end/i),
  kw("desenvolvedor de software", TIER1, "backend", /\bdesenvolvedor\s+de\s+software/i),
  kw("engenheiro de software", TIER1, "backend", /\bengenheiro\s+de\s+software/i),

  // Tier 2 — strong indicators
  kw("Express", TIER2, "backend", /\bexpress\.?js?\b/i),
  kw("NestJS", TIER2, "backend", /\bnest\.?js\b/i),
  kw("Fastify", TIER2, "backend"),
  kw("REST API", TIER2, "backend", /\brest\s*api/i),
  kw("GraphQL", TIER2, "backend"),
  kw("TypeORM", TIER2, "backend"),
  kw("Drizzle", TIER2, "backend"),
  kw("PostgreSQL", TIER2, "backend"),
  kw("MongoDB", TIER2, "backend"),
  kw("MySQL", TIER2, "backend"),
  kw("Redis", TIER2, "backend"),
  kw("Docker", TIER2, "backend"),
  kw("AWS", TIER2, "backend", /\baws\b/i),
  kw("GCP", TIER2, "backend", /\bgcp\b/i),
  kw("Azure", TIER2, "backend"),
  kw("Microservices", TIER2, "backend"),
  kw("Serverless", TIER2, "backend"),
  kw("Firebase", TIER2, "backend"),
  kw("Supabase", TIER2, "backend"),
  kw("Kafka", TIER2, "backend"),
  kw("RabbitMQ", TIER2, "backend"),
  kw("Kubernetes", TIER2, "backend"),
  kw("tRPC", TIER2, "backend", /\btrpc\b/i),
  kw("WebSocket", TIER2, "backend", /\bwebsocket/i),
  kw("OAuth", TIER2, "backend", /\boauth/i),
  kw("JWT", TIER2, "backend", /\bjwt\b/i),
  kw("Jest", TIER_MAIN, "backend", /\bjest\b/i),
  kw("LLM", TIER2, "backend", /\b(llms?|rag|openai|chatgpt|ia\s+generativa|generative\s+ai|gen\s?ai|ai\s+agents?|agentes?\s+de\s+ia)\b/i),
  kw("Cypress", TIER2, "backend"),
  kw("Testing Library", TIER2, "backend", /\btesting[\s-]library\b/i),

  // Tier 3 — supporting signals
  kw("SQL", TIER3, "backend", /\bsql\b/i),
  kw("NoSQL", TIER3, "backend", /\bnosql\b/i),
  kw("CI/CD", TIER3, "backend", /\bci\s*\/?\s*cd\b/i),
  kw("Git", TIER3, "backend", /\bgit\b/i),
  kw("Clean Code", TIER3, "backend", /\bclean[\s-]?code/i),
  kw("Linux", TIER3, "backend"),
  kw("Python", TIER2, "backend"),
  kw("Django", TIER2, "backend"),
  kw("FastAPI", TIER2, "backend"),
  kw("Nginx", TIER3, "backend", /\bnginx\b/i),
  kw("ElasticSearch", TIER3, "backend", /\belastic\s*search/i),
];

const ALL_KEYWORDS = [...FRONTEND_KEYWORDS, ...BACKEND_KEYWORDS];

// --- Gig / global-contractor penalty -----------------------------------
// Freelance gig platforms and Spanish-required postings — penalize them heavily.

const SPANISH_REQUIRED_PATTERN = /\bspanish\s+(proficiency|required|language)\b/i;
const GIG_PAYMENT_PATTERN = /\b(paypal\s+or\s+airtm|airtm|independent\s+contractor\s*\/\s*project[\s-]?based)\b/i;
const US_CLIENT_PATTERN = /\b(us[\s-]?based\s+client|u\.s\.[\s-]?based\s+client)\b/i;
const CONTRACT_GIG_PATTERN =
  /\bcontract\s+assignments?\s+require\s+fixed\s+weekly\s+hours\b/i;

// Known gig/contractor platforms that match developers with US clients — not genuine Brazilian jobs
const GIG_COMPANY_PATTERN = /\b(turing|toptal|lemon\.io|arc\.dev|andela|deel|remote\.com|gun\.io)\b/i;

function getGigPenalty(description: string, company: string): number {
  // Known gig platforms → penalize heavily
  if (GIG_COMPANY_PATTERN.test(company)) return -80;
  // Spanish required → almost certainly a LATAM-wide post, not Brazil-specific
  if (SPANISH_REQUIRED_PATTERN.test(description)) return -120;
  // Gig payment methods → freelance platform, not a real job
  if (GIG_PAYMENT_PATTERN.test(description)) return -120;
  // Turing-style "US-based client + contract assignments" pattern
  if (US_CLIENT_PATTERN.test(description) && CONTRACT_GIG_PATTERN.test(description)) return -60;
  return 0;
}

// --- Work authorization / visa restriction penalty ----------------------
// Jobs that require local work authorization (US green card, EU right to work, etc.)
// are NOT available to Brazilians applying remotely. Penalize them heavily.

// Hard exclusions — explicit work auth requirements
const WORK_AUTH_HARD_PATTERN =
  /\b(must\s+be\s+authorized?\s+to\s+work\s+in|authorized?\s+to\s+work\s+in\s+the|right\s+to\s+work\s+in(\s+the)?|eligible\s+to\s+work\s+in(\s+the)?|work\s+authorization\s+required|work\s+permit\s+required|must\s+hold\s+a\s+(valid\s+)?(work\s+)?visa|requires?\s+work\s+authorization|lawfully\s+authorized?\s+to\s+work)\b/i;

// Citizenship / residency requirements
const CITIZENSHIP_PATTERN =
  /\b(us\s+citizen(ship)?(\s+required| only)?|u\.s\.\s+citizen(ship)?|permanent\s+resident(s)?\s+(only|required)|citizens?\s+and\s+permanent\s+residents?\s+only|must\s+be\s+a\s+(us|u\.s\.)\s+(citizen|resident|national)|green\s+card\s+required|ead\s+card|security\s+clearance\s+required)\b/i;

// Soft exclusions — no sponsorship (means candidate must already have work auth)
const NO_SPONSORSHIP_PATTERN =
  /\b(no\s+visa?\s+sponsor(ship)?|sponsorship\s+(is\s+)?(not\s+(available|offered|provided)|unavailable)|cannot\s+sponsor|we\s+(do\s+not|don'?t|are\s+unable\s+to)\s+sponsor|not\s+able\s+to\s+(provide|offer)\s+sponsor|visa?\s+sponsorship\s+is\s+not)\b/i;

// Must be physically located in a specific country
const MUST_RESIDE_PATTERN =
  /\b(must\s+(reside|live|be\s+(based|located|residing))\s+in(\s+the)?\s+(united\s+states|usa?|u\.s\.a?|united\s+kingdom|uk|germany|australia|canada|france|netherlands|ireland)|candidates?\s+must\s+be\s+(based|located)\s+in(\s+the)?\s+(us|uk|eu))\b/i;

// US-only signals that are not phrased as work-auth requirements (benefits, residency, payroll type)
const US_ONLY_PATTERN =
  /\b(us[\s-]?only|usa[\s-]?only|u\.s\.[\s-]?only|united\s+states\s+only|us\s+residents?\s+only|(based|located|reside|residing|live)\s+in\s+the\s+(us|u\.s\.|usa|united\s+states)|within\s+the\s+(us|u\.s\.|usa|united\s+states)|401\s?\(?k\)?|1099|w-?2\s+(employee|employment|position|role|only))\b/i;

// Signals that a foreign job accepts candidates living in Brazil.
// Bare "anywhere"/"worldwide" are excluded: US postings use them in "anywhere in the US" or "customers worldwide".
const OPEN_TO_BRAZIL_PATTERN =
  /\b(latam|latin\s+america|south\s+america|brazil|brasil|nearshore|anywhere\s+in\s+the\s+world|remote\s*[-(,]?\s*worldwide|worldwide\s+remote|globally\s+remote|independent\s+contractor|contractor\s+(role|position|basis|agreement))\b/i;

const US_LOCATION_PATTERN = /\bunited\s+states\b|,\s*[A-Z]{2}$|\bbay\s+area\b|\bnew\s+york\s+city\b/;

function getAbroadEligibilityScore(description: string, location: string): number {
  const openToBrazil = OPEN_TO_BRAZIL_PATTERN.test(`${description} ${location}`);
  const usOnly = US_ONLY_PATTERN.test(description);
  if (openToBrazil && !usOnly) return 50;
  if (openToBrazil && usOnly) return 0;
  if (usOnly) return -150;
  // A US-located "remote" job with no international signal is almost always US-only
  if (US_LOCATION_PATTERN.test(location)) return -100;
  return 0;
}

function getWorkAuthPenalty(description: string): number {
  // Hard requirement for local work auth → definitely not available to Brazilians
  if (WORK_AUTH_HARD_PATTERN.test(description)) return -200;
  // Requires specific citizenship/residency
  if (CITIZENSHIP_PATTERN.test(description)) return -200;
  // Must physically reside in a restricted country
  if (MUST_RESIDE_PATTERN.test(description)) return -150;
  // No sponsorship = candidate must already have work auth in that country
  if (NO_SPONSORSHIP_PATTERN.test(description)) return -100;
  return 0;
}

// --- Work modality bonus -----------------------------------------------

const REMOTE_PATTERN = /\b(remoto|remote|100%?\s*remoto?|trabalho\s+remoto|home[\s-]?office)\b/i;
const HYBRID_WORD_PATTERN = /\b(h[íi]brid[oa]|hybrid)\b/i;
// Descriptions need work-model context: "aplicativos híbridos"/"hybrid apps" are mobile tech, not a schedule
const HYBRID_SCHEDULE_PATTERN =
  /\b(modelo|regime|formato|modalidade|trabalho|atua[çc][ãa]o|vaga|jornada)\s+(de\s+trabalho\s+)?(é\s+)?h[íi]brid[oa]\b|\bh[íi]brid[oa]\s*[(:–-]|\bhybrid\s+(work|working|model|role|position|schedule|setup|arrangement)\b|\(hybrid\)|\b\d\s*x?\s*(dias?|vezes)\s+(na|por)\s+semana\b|\bdias?\s+presencia(l|is)\b|\bdays?\s+(a|per)\s+week\s+(in|at)\s+the\s+office\b/i;
// "home office, escritório ou modelo híbrido" lets the candidate choose — not a hybrid requirement
const FLEXIBLE_MODEL_PATTERN = /\bou\s+(em\s+)?(um\s+)?(modelo\s+)?h[íi]brid[oa]\b|\bh[íi]brid[oa]\s+ou\b|\bor\s+hybrid\b|\bhybrid\s+or\b/i;
const ONSITE_PATTERN = /\b(presencial|on[\s-]?site|onsite)\b/i;

const HOME_CITY_PATTERN = /\bcuiab[aá]/i;

function getWorkModalityBonus(title: string, description: string, location: string): number {
  // Natan lives in Cuiabá: hybrid or onsite there is as good as remote
  if (HOME_CITY_PATTERN.test(location)) return 60;
  const text = `${title} ${description} ${location}`;
  // Hybrid first: hybrid postings describe their remote days ("2 dias home office")
  const hybridRequired =
    HYBRID_WORD_PATTERN.test(`${title} ${location}`) ||
    (HYBRID_SCHEDULE_PATTERN.test(description) && !FLEXIBLE_MODEL_PATTERN.test(description));
  if (hybridRequired) return -300;
  if (REMOTE_PATTERN.test(text)) return 60;
  if (ONSITE_PATTERN.test(text)) return -15;
  return 0;
}

// --- Location penalty (non-Brazilian, non-remote) ----------------------

const BRAZIL_PATTERN =
  /\b(brasil|brazil|são paulo|sao paulo|rio de janeiro|belo horizonte|curitiba|porto alegre|salvador|fortaleza|recife|manaus|belém|belem|goiânia|goiania|campinas|florianópolis|florianopolis|vitória|vitoria|natal|maceió|maceio|teresina|campo grande|joão pessoa|joao pessoa|aracaju|macapá|macapa|boa vista|palmas|porto velho|rio branco|sp|rj|mg|rs|pr|sc|ba|ce|pe|am|pa|go|es|rn|pb|al|pi|ms|mt|df|to|ro|ac|ap|rr|ma|se)\b/i;

const FOREIGN_COUNTRY_PATTERN =
  /\b(united states|usa|u\.s\.a|new york|san francisco|london|united kingdom|uk|germany|deutschland|france|paris|spain|españa|canada|toronto|vancouver|australia|sydney|melbourne|netherlands|amsterdam|sweden|stockholm|portugal|lisbon|lisboa|argentina|buenos aires|chile|santiago|colombia|bogotá|bogota|mexico|méxico|india|bangalore|mumbai|china|beijing|singapore|dubai|uae|japan|tokyo|israel|tel aviv|remote worldwide|worldwide|anywhere|global)\b/i;

function getLocationPenalty(title: string, description: string, location: string): number {
  const fullText = `${title} ${description} ${location}`;
  const hasRemote = REMOTE_PATTERN.test(fullText);

  // If remote signal exists anywhere → no penalty
  if (hasRemote) return 0;

  // If location is clearly Brazilian → no penalty
  if (BRAZIL_PATTERN.test(location)) return 0;

  // If location is clearly foreign and no remote signal → penalize
  if (FOREIGN_COUNTRY_PATTERN.test(location)) return -30;

  return 0;
}

// --- Stack mismatch penalty ---------------------------------------------
// Descriptions often list React/TS as "diferencial"; the title shows the real main stack.

// Frontend/mobile can be any framework; the backend must be JavaScript/TypeScript or Python.
const OFF_STACK_PATTERN =
  /(^|[^a-z0-9]|asp)\.net\b|\bc#|\bjava\b|\bspring\s*boot\b|\bphp\b|\blaravel\b|\bruby\b|\brails\b|\bgolang\b|\bdelphi\b|\babap\b|\bcobol\b/i;
const ALLOWED_BACKEND_PATTERN = /\b(node\.?js|node|nest\.?js|express\.?js|fastify|python|django|flask|fastapi)\b/i;
const FULLSTACK_TITLE_PATTERN = /\bfull[\s-]?stack\b/i;
const BACKEND_TITLE_PATTERN = /\bback[\s-]?end\b/i;
const FRONT_TITLE_PATTERN = /\b(front[\s-]?end|react|mobile|ios|android|flutter|angular|vue(\.?js)?|ui)\b/i;

// Platform/role niches that list JavaScript in the description but are not product development
const OFF_ROLE_TITLE_PATTERN =
  /\b(sharepoint|salesforce|servicenow|sitecore|power\s*(platform|apps|bi)|dynamics|sap|outsystems|low[\s-]?code|rpa|qa|quality\s+assurance|tester|testes|devops|sre|dados|data\s+(engineer|analyst|scientist)|sales|vendas|marketing|gtm|forward[\s-]deployed|fde|est[aá]gi(o|[aá]ri[oa])|intern(ship)?|trainee|graduate)\b/i;

function getStackMismatchPenalty(title: string, description: string): number {
  if (OFF_STACK_PATTERN.test(title) || OFF_ROLE_TITLE_PATTERN.test(title)) return -300;

  const fullstack = FULLSTACK_TITLE_PATTERN.test(title);
  const backend = BACKEND_TITLE_PATTERN.test(title);
  if (FRONT_TITLE_PATTERN.test(title) && !fullstack && !backend) return 0;

  // Fullstack/generic titles often hide the backend language in the description ("Desenvolvedor Full Stack" + Java)
  if (OFF_STACK_PATTERN.test(description) && !ALLOWED_BACKEND_PATTERN.test(`${title} ${description}`)) return -300;
  if (backend && !fullstack) return -50;
  return 0;
}

// --- Candidate requirements (from Natan's application triage) -------------
// ~4.7 years of experience; only required-years phrasing counts — "filhos de 6 anos" and "há 15 anos" are noise,
// and ranges ("3-7 years", "3 a 7 anos") start below 6
const YEARS_REQUIRED_PATTERN =
  /(?<!\d\s*(-|–|a|to)\s*)\b([6-9]|1\d)\s*\+?\s*(anos|years)\s+(ou\s+mais\s+)?(de\s+)?(experi[êe]ncia|of\s+(professional\s+|hands-on\s+|relevant\s+|industry\s+)?experience)|\b(m[íi]nimo|at\s+least|minimum\s+of)\s+(de\s+)?([6-9]|1\d)\s+(anos|years)|\bexperi[êe]ncia\s+(m[íi]nima\s+)?de\s+([6-9]|1\d)\s*\+?\s*anos/i;
const RESIDENCY_REQUIRED_PATTERN =
  /\b(necess[áa]rio|obrigat[óo]rio|precisa|deve|ser)\s+(residir|morar)\s+(em|na|no|nas|nos)\s+(?!(o\s+)?bra[sz]il)/i;
// "Vagas abertas a PcD" is common and fine; only PcD-exclusive postings are out
const PCD_EXCLUSIVE_TITLE_PATTERN = /\b(pcd|pwd|pessoas?\s+com\s+defici[eê]ncia|people\s+with\s+disabilit(y|ies))\b/i;
const PCD_EXCLUSIVE_DESCRIPTION_PATTERN = /\bexclusiva(s|mente)?\s+(para|a)\s+(pcd|pessoas?\s+com\s+defici[eê]ncia)/i;

function getRequirementsPenalty(title: string, description: string): number {
  if (PCD_EXCLUSIVE_TITLE_PATTERN.test(title) || PCD_EXCLUSIVE_DESCRIPTION_PATTERN.test(description)) return -300;
  if (YEARS_REQUIRED_PATTERN.test(description)) return -300;
  if (RESIDENCY_REQUIRED_PATTERN.test(description)) return -300;
  return 0;
}

// --- Seniority bonus ---------------------------------------------------

const PLENO_PATTERN = /\bpleno\b/i;
// Title-only: in descriptions "mid" and "PL/SQL" are noise ("mid-sized company")
const PLENO_TITLE_PATTERN = /\bpl\b(?!\s*\/\s*sql)|\bmid(dle)?([\s-]?level)?\b|\bsemi[\s-]?s[êe]nior\b/i;
const JUNIOR_PATTERN = /\b(j[úu]nior|jr\.?|entry[\s-]?level|associate)\b/i;
const SENIOR_PATTERN = /\bs[êe]nior\b/i;

function getSeniorityBonus(title: string, description: string, market: "brazil" | "intl"): number {
  const text = `${title} ${description}`;
  if (market === "brazil") {
    if (PLENO_PATTERN.test(text) || PLENO_TITLE_PATTERN.test(title)) return 60;
    if (SENIOR_PATTERN.test(text)) return 0;
    if (JUNIOR_PATTERN.test(text)) return 5;
    return 0;
  } else {
    // intl: favor jr/entry-level, penalize senior
    if (JUNIOR_PATTERN.test(text)) return 60;
    if (PLENO_PATTERN.test(text)) return 5;
    if (SENIOR_PATTERN.test(text)) return -30;
    return 0;
  }
}

// --- "React" disambiguation (avoid non-programming uses) ----------------

const REACT_PATTERN = /\breact\b/i;
const REACT_POSITIVE = /\b(component|hook|jsx|tsx|redux|next\.?js|state\s+management|frontend|front[\s-]?end|ui|web\s+app|react\s*native|developer|engineer|typescript)\b/i;
const REACT_NEGATIVE = /\b(chemical\s+react|nuclear\s+react|emotional\s+react)\b/i;

function getReactWeight(text: string): number {
  const hasPositive = REACT_POSITIVE.test(text);
  const hasNegative = REACT_NEGATIVE.test(text);

  if (hasPositive && !hasNegative) return 1;
  if (hasNegative && !hasPositive) return 0;
  if (hasPositive && hasNegative) return 0.5;
  return 0.5;
}

// --- Scoring engine -----------------------------------------------------

function matchKeywords(
  text: string,
  location: "title" | "description",
  keywords: KeywordDef[]
): KeywordMatch[] {
  const matches: KeywordMatch[] = [];
  for (const kwd of keywords) {
    if (kwd.pattern.test(text)) {
      const weight = location === "title" ? kwd.weights[0] : kwd.weights[1];
      matches.push({
        keyword: kwd.label,
        location,
        weight,
        track: kwd.track,
      });
    }
  }
  return matches;
}

export function scoreJob(job: StoredJob, market: "brazil" | "intl" = "brazil"): ScoredJob | null {
  const titleLower = job.title.toLowerCase();
  const descLower = job.description.toLowerCase();
  const fullText = `${titleLower} ${descLower}`;

  const matches: KeywordMatch[] = [
    ...matchKeywords(titleLower, "title", ALL_KEYWORDS),
    ...matchKeywords(descLower, "description", ALL_KEYWORDS),
  ];

  // Handle "React" as a special keyword (disambiguation)
  if (REACT_PATTERN.test(fullText)) {
    const reactMultiplier = getReactWeight(fullText);
    if (reactMultiplier > 0) {
      if (REACT_PATTERN.test(titleLower)) {
        matches.push({
          keyword: "React",
          location: "title",
          weight: Math.round(TIER_MAIN[0] * reactMultiplier),
          track: "frontend",
        });
      }
      if (REACT_PATTERN.test(descLower)) {
        matches.push({
          keyword: "React",
          location: "description",
          weight: Math.round(TIER_MAIN[1] * reactMultiplier),
          track: "frontend",
        });
      }
    }
  }

  if (matches.length === 0) return null;

  // Deduplicate: same keyword + same location -> keep highest weight
  const deduped = new Map<string, KeywordMatch>();
  for (const m of matches) {
    const key = `${m.keyword}|${m.location}`;
    const existing = deduped.get(key);
    if (!existing || m.weight > existing.weight) {
      deduped.set(key, m);
    }
  }

  const uniqueMatches = Array.from(deduped.values());
  const frontendScore = uniqueMatches
    .filter((m) => m.track === "frontend")
    .reduce((sum, m) => sum + m.weight, 0);
  const backendScore = uniqueMatches
    .filter((m) => m.track === "backend")
    .reduce((sum, m) => sum + m.weight, 0);
  const modalityBonus = getWorkModalityBonus(job.title, job.description, job.location);
  const seniorityBonus = getSeniorityBonus(job.title, job.description, market);
  const locationPenalty = getLocationPenalty(job.title, job.description, job.location);
  const gigPenalty = getGigPenalty(job.description, job.company);
  const workAuthPenalty = getWorkAuthPenalty(job.description);
  const eligibilityScore = market === "intl" ? getAbroadEligibilityScore(job.description, job.location) : 0;
  const stackPenalty = getStackMismatchPenalty(job.title, job.description);
  const requirementsPenalty = getRequirementsPenalty(job.title, job.description);
  const score = frontendScore + backendScore + modalityBonus + seniorityBonus + locationPenalty + gigPenalty + workAuthPenalty + eligibilityScore + stackPenalty + requirementsPenalty;

  if (score < MIN_SCORE) return null;

  let track: JobTrack;
  if (frontendScore > 0 && backendScore > 0) track = "fullstack";
  else if (frontendScore > backendScore) track = "frontend";
  else track = "backend";

  return {
    ...job,
    score,
    frontendScore,
    backendScore,
    track,
    matchedKeywords: uniqueMatches,
  };
}

export function scoreJobs(jobs: StoredJob[], market: "brazil" | "intl" = "brazil"): ScoredJob[] {
  const scored: ScoredJob[] = [];
  for (const job of jobs) {
    const result = scoreJob(job, market);
    if (result) scored.push(result);
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

// --- LinkedIn post prefilter --------------------------------------------
// The post search query matches "vaga"/"contratando", which also hits candidates announcing they are
// looking for work. Dropping them here avoids spending an AI call on obvious noise.

const JOB_SEEKER_PATTERN =
  /(#opentowork|open\s+to\s+work|estou\s+(aberto|aberta|dispon[ií]vel)\s+(a|para)\s+(novas\s+)?oportunidades|estou\s+(em\s+busca|buscando|procurando)\s+(de\s+)?(uma|minha|um)\b|em\s+busca\s+da\s+minha|buscando\s+minha|(^|[^a-zà-ú])(busco|procuro)\s+(uma\s+)?(nova\s+)?(oportunidade|recoloca[çc][ãa]o|vaga)|meu\s+portf[óo]lio|looking\s+for\s+(my\s+first|a\s+new)\s+(job|role|position|opportunity))/i;

export function isJobSeekerPost(content: string): boolean {
  return JOB_SEEKER_PATTERN.test(content);
}
