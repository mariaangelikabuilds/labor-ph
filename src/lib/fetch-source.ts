import { request as httpsRequest } from 'node:https';
import { spawn } from 'node:child_process';
import { URL } from 'node:url';
import robotsParser from 'robots-parser';
import * as cheerio from 'cheerio';
import { PDFParse } from 'pdf-parse';

const USER_AGENT =
  'Mozilla/5.0 (compatible; labor-ph-ingest/0.1; +https://github.com/mariaangelikabuilds/labor-ph)';
const FETCH_TIMEOUT_MS = 30_000;
const HOST_DELAY_MS = 2_000;

const lastFetchByHost = new Map<string, number>();

type FetchResult = { ok: boolean; status: number; bytes: Buffer };

function httpsGetOnce(url: string): Promise<FetchResult> {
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

function curlGet(url: string): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', [
      '-s',
      '-L',
      '--max-time', String(Math.floor(FETCH_TIMEOUT_MS / 1000)),
      '-w', '\n%{http_code}',
      '-A', USER_AGENT,
      '-H', 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      '-H', 'Accept-Language: en-US,en;q=0.9',
      url,
    ]);
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.stderr.on('data', (c: Buffer) => errChunks.push(c));
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`curl exit ${code}: ${Buffer.concat(errChunks).toString('utf8')}`));
      }
      const buf = Buffer.concat(chunks);
      const nl = buf.lastIndexOf(0x0a);
      if (nl < 0) return reject(new Error('curl output missing status line'));
      const status = parseInt(buf.slice(nl + 1).toString('utf8'), 10);
      const body = buf.slice(0, nl);
      resolve({ ok: status >= 200 && status < 300, status, bytes: body });
    });
  });
}

const MAX_FETCH_RETRIES = 2;

async function httpsGetWithTimeout(url: string): Promise<FetchResult> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_FETCH_RETRIES; attempt++) {
    try {
      const res = await curlGet(url);
      if (res.ok) return res;
      if (res.status === 403 || res.status === 429 || res.status >= 500) {
        if (attempt === MAX_FETCH_RETRIES) return res;
        const waitMs = 3000 * (attempt + 1);
        console.warn(`fetch retry ${attempt + 1}/${MAX_FETCH_RETRIES} after ${waitMs}ms (status ${res.status}): ${url}`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt === MAX_FETCH_RETRIES) throw err;
      const waitMs = 3000 * (attempt + 1);
      console.warn(`fetch retry ${attempt + 1}/${MAX_FETCH_RETRIES} after ${waitMs}ms (error): ${url}`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr ?? new Error('exhausted retries');
}

const robotsCache = new Map<string, boolean>();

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
  const cached = robotsCache.get(u.host);
  if (cached !== undefined) {
    if (!cached) return true;
    const cachedRules = robotsRulesCache.get(u.host);
    if (cachedRules) {
      const allowed = cachedRules.isAllowed(targetUrl, USER_AGENT);
      return allowed !== false;
    }
  }
  const robotsUrl = `${u.protocol}//${u.host}/robots.txt`;
  try {
    await rateLimit(u.host);
    const res = await curlGet(robotsUrl);
    if (!res.ok) {
      robotsCache.set(u.host, false);
      return true;
    }
    const body = res.bytes.toString('utf8');
    const parser = robotsParser(robotsUrl, body);
    robotsCache.set(u.host, true);
    robotsRulesCache.set(u.host, parser);
    const allowed = parser.isAllowed(targetUrl, USER_AGENT);
    return allowed !== false;
  } catch {
    robotsCache.set(u.host, false);
    return true;
  }
}

const robotsRulesCache = new Map<string, ReturnType<typeof robotsParser>>();

export type FetchedDocument = {
  rawBytes: Uint8Array;
  html: string;
  title: string;
  bodyText: string;
};

function splitInlineHeaders(text: string): string {
  return text.replace(
    /(?<=\S)\s+(Article|Section|Art\.?)\s+(\d+)/gi,
    '\n\n$1 $2',
  );
}

function extractBody($: cheerio.CheerioAPI): string {
  $('script, style, nav, header, footer, aside, .nav, .navigation, .menu, .sidebar').remove();

  const candidates = ['.entry-content', 'article', 'main', '#content', 'body'];
  for (const sel of candidates) {
    const node = $(sel).first();
    if (node.length === 0) continue;
    const blocks: string[] = [];
    node.find('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre').each((_, el) => {
      const t = splitInlineHeaders($(el).text().trim());
      if (t.length > 0) blocks.push(t);
    });
    if (blocks.length > 0) return blocks.join('\n\n');
    const raw = splitInlineHeaders(node.text().trim());
    if (raw.length > 0) return raw;
  }
  return splitInlineHeaders($('body').text().trim());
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

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: bytes });
  try {
    const result = await parser.getText();
    return result.text ?? '';
  } finally {
    await parser.destroy();
  }
}

async function tryPdfUrl(pdfUrl: string, htmlBody: string): Promise<string> {
  try {
    const pdfRes = await httpsGetWithTimeout(pdfUrl);
    if (!pdfRes.ok) {
      console.warn(`PDF fallback: HTTP ${pdfRes.status} fetching ${pdfUrl}`);
      return htmlBody;
    }
    const pdfText = await extractPdfText(new Uint8Array(pdfRes.bytes));
    const cleaned = splitInlineHeaders(pdfText.trim());
    if (cleaned.length > htmlBody.length) {
      console.log(`PDF fallback: using ${cleaned.length} chars from ${pdfUrl} (HTML had ${htmlBody.length})`);
      return cleaned;
    }
    return htmlBody;
  } catch (err) {
    console.warn(`PDF fallback failed for ${pdfUrl}: ${(err as Error).message}`);
    return htmlBody;
  }
}

async function maybePdfFallback(
  $: cheerio.CheerioAPI,
  htmlBody: string,
): Promise<string> {
  let embedSrc: string | undefined;
  for (const el of $('embed').toArray()) {
    const src = $(el).attr('src');
    if (src && src.toLowerCase().includes('.pdf')) {
      embedSrc = src;
      break;
    }
  }
  if (embedSrc) return tryPdfUrl(embedSrc, htmlBody);

  let pdfLink: string | undefined;
  for (const el of $('a').toArray()) {
    const href = $(el).attr('href');
    if (href && href.toLowerCase().includes('.pdf')) {
      pdfLink = href;
      break;
    }
  }
  if (pdfLink) return tryPdfUrl(pdfLink, htmlBody);

  return htmlBody;
}

function detectCharset(rawBinary: string, contentTypeLine: string): string {
  const ctMatch = contentTypeLine.match(/charset=([^\s;,]+)/i);
  if (ctMatch) return ctMatch[1].toLowerCase();

  const metaCharset = rawBinary.match(
    /<meta[^>]+charset=["']?\s*([^"';\s>]+)/i,
  );
  if (metaCharset) return metaCharset[1].toLowerCase();

  const metaHttp = rawBinary.match(
    /<meta[^>]+http-equiv=["']?content-type["']?[^>]+content=["'][^"']*charset=([^"';\s]+)/i,
  );
  if (metaHttp) return metaHttp[1].toLowerCase();

  return 'utf-8';
}

function isLatin1Charset(charset: string): boolean {
  return /^(iso-8859-1|latin-?1|windows-1252|cp1252|x-ansi)$/i.test(charset);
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

  // Decode as binary (lossless) to inspect charset declarations before committing to an encoding.
  const rawBinary = res.bytes.toString('binary');
  const charset = detectCharset(rawBinary, '');
  const html = isLatin1Charset(charset)
    ? res.bytes.toString('latin1')
    : res.bytes.toString('utf8');

  const $ = cheerio.load(html);
  const htmlBody = extractBody($);
  const bodyText = await maybePdfFallback($, htmlBody);
  if (bodyText.length === 0) {
    throw new Error(`fetched ${url} but body extraction yielded empty text`);
  }
  const title = extractTitle($);

  return { rawBytes: buf, html, title, bodyText };
}
