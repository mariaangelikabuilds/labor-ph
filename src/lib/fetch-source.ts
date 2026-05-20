import { request as httpsRequest } from 'node:https';
import { URL } from 'node:url';
import robotsParser from 'robots-parser';
import * as cheerio from 'cheerio';

const USER_AGENT =
  'Mozilla/5.0 (compatible; labor-ph-ingest/0.1; +https://github.com/mariaangelikabuilds/labor-ph)';
const FETCH_TIMEOUT_MS = 30_000;
const HOST_DELAY_MS = 2_000;

const lastFetchByHost = new Map<string, number>();

type FetchResult = { ok: boolean; status: number; bytes: Buffer };

function httpsGetWithTimeout(url: string): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);

    const req = httpsRequest(
      {
        method: 'GET',
        host: parsed.host,
        path: `${parsed.pathname}${parsed.search}`,
        signal: ctrl.signal,
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          clearTimeout(timer);
          const status = res.statusCode ?? 0;
          resolve({ ok: status >= 200 && status < 300, status, bytes: Buffer.concat(chunks) });
        });
        res.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      },
    );
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end();
  });
}

async function rateLimit(host: string): Promise<void> {
  const last = lastFetchByHost.get(host);
  if (last !== undefined) {
    const elapsed = Date.now() - last;
    if (elapsed < HOST_DELAY_MS) {
      await new Promise((r) => setTimeout(r, HOST_DELAY_MS - elapsed));
    }
  }
  lastFetchByHost.set(host, Date.now());
}

async function isAllowed(targetUrl: string): Promise<boolean> {
  const u = new URL(targetUrl);
  const robotsUrl = `${u.protocol}//${u.host}/robots.txt`;
  try {
    await rateLimit(u.host);
    const res = await httpsGetWithTimeout(robotsUrl);
    if (!res.ok) return true;
    const body = res.bytes.toString('utf8');
    const parser = robotsParser(robotsUrl, body);
    const allowed = parser.isAllowed(targetUrl, USER_AGENT);
    return allowed !== false;
  } catch {
    return true;
  }
}

export type FetchedDocument = {
  rawBytes: Uint8Array;
  html: string;
  title: string;
  bodyText: string;
};

function extractBody($: cheerio.CheerioAPI): string {
  $('script, style, nav, header, footer, aside, .nav, .navigation, .menu, .sidebar').remove();

  const candidates = ['.entry-content', 'article', 'main', '#content', 'body'];
  for (const sel of candidates) {
    const node = $(sel).first();
    if (node.length === 0) continue;
    const blocks: string[] = [];
    node.find('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre').each((_, el) => {
      const t = $(el).text().trim();
      if (t.length > 0) blocks.push(t);
    });
    if (blocks.length > 0) return blocks.join('\n\n');
    const raw = node.text().trim();
    if (raw.length > 0) return raw;
  }
  return $('body').text().trim();
}

function stripSiteSuffix(raw: string): string {
  return raw.split(' | ')[0].trim();
}

function extractTitle($: cheerio.CheerioAPI): string {
  const entryTitle = $('.entry-title').first().text().trim();
  if (entryTitle.length > 0) return stripSiteSuffix(entryTitle);
  const entryContentH1 = $('.entry-content h1').first().text().trim();
  if (entryContentH1.length > 0) return stripSiteSuffix(entryContentH1);
  const og = $('meta[property="og:title"]').attr('content')?.trim();
  if (og) return stripSiteSuffix(og);
  const titleTag = $('title').first().text().trim();
  if (titleTag.length > 0) return stripSiteSuffix(titleTag);
  const h1 = $('h1').first().text().trim();
  if (h1.length > 0) return stripSiteSuffix(h1);
  return 'Untitled';
}

export async function fetchDocument(url: string): Promise<FetchedDocument> {
  const allowed = await isAllowed(url);
  if (!allowed) {
    throw new Error(`robots.txt disallows ${url} for ${USER_AGENT}`);
  }
  const host = new URL(url).host;
  await rateLimit(host);

  const res = await httpsGetWithTimeout(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }

  const buf = new Uint8Array(res.bytes);
  const html = res.bytes.toString('utf8');
  const $ = cheerio.load(html);
  const bodyText = extractBody($);
  if (bodyText.length === 0) {
    throw new Error(`fetched ${url} but body extraction yielded empty text`);
  }
  const title = extractTitle($);

  return { rawBytes: buf, html, title, bodyText };
}
