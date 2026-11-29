import {sanitize} from './security.js';

export interface ExternalSearchResult {
  title: string;
  url: string;
  snippet?: string;
  publishedDate?: string;
}

export type ExternalSearchProvider = (query: string) => Promise<ExternalSearchResult[]>;

export class ExternalSearchError extends Error {
  constructor(public readonly code: 'rate-limit' | 'monthly-limit' | 'unavailable' | 'invalid-response') {
    super(code);
    this.name = 'ExternalSearchError';
  }
}

// Only public real-estate sources requested for the Egyptian pilot are queried.
// Results still require manual review; this is not an authorized inventory feed.
export const EXTERNAL_SEARCH_DOMAINS = [
  'facebook.com',
  'dubizzle.com.eg',
  'bayut.eg',
  'propertyfinder.eg',
  'aqarmap.com.eg',
] as const;

const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const privateContactPattern = /(?:اسم\s*)?(?:المالك|صاحب\s*(?:الشقة|الوحدة|العقار)|رقم\s*(?:المالك|الهاتف|الموبايل)|تليفون\s*(?:المالك)?|owner(?:\s*name)?|seller(?:\s*name)?|contact\s*(?:number|details?))\s*[:：]?\s*[^\n،,;؛]{0,100}/gi;

export function externalText(value: unknown, maxLength = 320): string {
  if (typeof value !== 'string') return '';
  return sanitize(value)
    .replace(emailPattern, '[بيانات تواصل محجوبة]')
    .replace(privateContactPattern, '[بيانات المالك محجوبة]')
    .replace(/@[A-Z0-9_]{3,}/gi, '[حساب محجوب]')
    .replace(/[<>`*_#]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function permittedUrl(value: unknown): string | undefined {
  try {
    const url = new URL(String(value ?? ''));
    if (url.protocol !== 'https:' || url.username || url.password) return;
    const host = url.hostname.toLowerCase();
    const allowed = EXTERNAL_SEARCH_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`));
    if (!allowed) return;
    if (host.endsWith('facebook.com') && !/^\/(?:marketplace|groups)(?:\/|$)/i.test(url.pathname)) return;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return;
  }
}

export function normalizeExternalResults(value: unknown): ExternalSearchResult[] {
  if (!value || typeof value !== 'object') throw new ExternalSearchError('invalid-response');
  const rows = Array.isArray(value) ? value : (value as {results?: unknown}).results;
  if (!Array.isArray(rows)) throw new ExternalSearchError('invalid-response');
  const results: ExternalSearchResult[] = [];
  // Listing portals first, Facebook last; stable otherwise (Tavily order kept).
  const rank = (raw: unknown) => /facebook.com/i.test(String((raw as {url?: unknown})?.url ?? '')) ? 1 : 0;
  for (const raw of [...rows].sort((a, b) => rank(a) - rank(b))) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const url = permittedUrl(row.url);
    const title = externalText(row.title, 160);
    if (!url || !title) continue;
    const snippet = externalText(row.snippet ?? row.content, 320);
    const publishedDate = externalText(row.published_date, 40);
    results.push({title, url, ...(snippet ? {snippet} : {}), ...(publishedDate ? {publishedDate} : {})});
    if (results.length === 2) break;
  }
  return results;
}

export function createTavilySearch(apiKey: string, fetcher: typeof fetch = fetch): ExternalSearchProvider {
  return async query => {
    const cleanQuery = externalText(query, 500);
    if (!cleanQuery) return [];
    let response: Response;
    try {
      response = await fetcher('https://api.tavily.com/search', {
        method: 'POST',
        redirect: 'error',
        headers: {authorization: `Bearer ${apiKey}`, 'content-type': 'application/json'},
        body: JSON.stringify({
          query: cleanQuery,
          search_depth: 'advanced',
          max_results: 10, // ranked (portals before Facebook) then trimmed to 2 in normalizeExternalResults
          topic: 'general',
          include_answer: false,
          include_raw_content: false,
          include_images: false,
          include_published_date: true,
          include_domains: [...EXTERNAL_SEARCH_DOMAINS],
          include_domains_mode: 'restrict',
          country: 'egypt',
          language: 'ar',
          filter_by_language: false,
          safe_search: true,
          include_usage: false,
        }),
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      throw new ExternalSearchError('unavailable');
    }
    if (response.status === 429) throw new ExternalSearchError('rate-limit');
    if (response.status === 432) throw new ExternalSearchError('monthly-limit');
    if (!response.ok) throw new ExternalSearchError('unavailable');
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ExternalSearchError('invalid-response');
    }
    return normalizeExternalResults(data);
  };
}
