// Website Contact & Social Extractor — core logic.
// No npm dependencies: global fetch + regex HTML parsing only.
// fetchFn is injectable so tests run with fixtures and no network.

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}/g;
const HREF_RE = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const JUNK_EMAIL_DOMAINS = [
    'example.com', 'example.org', 'example.net', 'domain.com', 'email.com',
    'yourdomain.com', 'your-domain.com', 'company.com', 'sentry.io',
    'wixpress.com', 'sentry.wixpress.com',
];
const JUNK_EMAIL_LOCALS = ['your', 'yourname', 'your-name', 'name', 'user', 'username', 'placeholder'];
const FILE_EXT_RE = /\.(png|jpe?g|gif|svg|webp|ico|css|js|json|xml|pdf|zip|mp4|woff2?|ttf)$/i;

export function normalizeWebsite(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s) return null;
    // Accept an email and use its domain.
    const emailMatch = s.match(/^[^\s@]+@([^\s@]+)$/);
    if (emailMatch) s = emailMatch[1];
    if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
    try {
        const url = new URL(s);
        if (!['http:', 'https:'].includes(url.protocol)) return null;
        if (!url.hostname.includes('.')) return null;
        url.hash = '';
        return url.toString();
    } catch {
        return null;
    }
}

export function decodeHtmlEntities(text) {
    return String(text)
        .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
        .replace(/&commat;/gi, '@')
        .replace(/&period;/gi, '.')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&nbsp;/gi, ' ');
}

/** Decode a Cloudflare email-protection hex string (data-cfemail / #hex). */
export function decodeCloudflareEmail(hex) {
    if (!hex || hex.length < 4 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
    const key = parseInt(hex.slice(0, 2), 16);
    let out = '';
    for (let i = 2; i < hex.length; i += 2) {
        out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    }
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out) ? out.toLowerCase() : null;
}

function isJunkEmail(email) {
    const [local, domain] = email.split('@');
    if (!local || !domain) return true;
    if (FILE_EXT_RE.test(domain)) return true; // e.g. icon@2x.png
    if (JUNK_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return true;
    if (JUNK_EMAIL_LOCALS.includes(local)) return true;
    if (/^\d+$/.test(local)) return true;
    return false;
}

function addEmail(set, raw) {
    if (!raw) return;
    const email = decodeHtmlEntities(raw).trim().toLowerCase()
        .replace(/^mailto:/i, '').split('?')[0]
        .replace(/[.,;:)\]}>'"]+$/, '');
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/.test(email) && !isJunkEmail(email)) {
        set.add(email);
    }
}

export function extractEmails(html) {
    const found = new Set();
    const decoded = decodeHtmlEntities(html);

    // Cloudflare email protection: data-cfemail="hex" and /cdn-cgi/l/email-protection#hex
    for (const m of decoded.matchAll(/data-cfemail\s*=\s*["']([0-9a-fA-F]+)["']/gi)) {
        addEmail(found, decodeCloudflareEmail(m[1]));
    }
    for (const m of decoded.matchAll(/email-protection#([0-9a-fA-F]+)/gi)) {
        addEmail(found, decodeCloudflareEmail(m[1]));
    }

    // mailto: links (may carry ?subject=...)
    for (const m of decoded.matchAll(/mailto:([^"'<>\s]+)/gi)) addEmail(found, m[1]);

    // Plain addresses anywhere in the markup/text.
    for (const m of decoded.matchAll(EMAIL_RE)) addEmail(found, m[0]);

    // Obfuscated: name [at] domain [dot] com / name(at)domain(dot)com /
    // name {at} domain {dot} co {dot} uk / name at domain dot com
    const obfuscated = /([a-zA-Z0-9._%+-]+)\s*(?:\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\}|\s+at\s+)\s*([a-zA-Z0-9-]+(?:\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|\s+dot\s+|\.)\s*[a-zA-Z0-9-]+)+)/gi;
    for (const m of decoded.matchAll(obfuscated)) {
        const domain = m[2]
            .replace(/\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|\s+dot\s+)\s*/gi, '.')
            .replace(/\s*\.\s*/g, '.')
            .toLowerCase();
        // Bracketed forms ([at]/(dot)) are unambiguous. The spaced form
        // ("name at domain dot com") also matches prose ("meet at noon dot
        // tomorrow"), so for that variant require a well-known TLD.
        const bracketed = /[[({]/.test(m[0]);
        const tld = domain.split('.').pop();
        const KNOWN_TLDS = ['com', 'net', 'org', 'io', 'co', 'uk', 'de', 'fr', 'nl', 'au', 'ca', 'us', 'info', 'biz', 'me', 'ai', 'app', 'dev', 'xyz', 'eu', 'in', 'jp', 'cn', 'br', 'es', 'it', 'se', 'ch', 'be', 'at', 'nz', 'za', 'sg', 'hk'];
        if (/\.[a-z]{2,24}$/.test(domain) && (bracketed || KNOWN_TLDS.includes(tld))) {
            addEmail(found, `${m[1]}@${domain}`);
        }
    }

    return [...found].sort();
}

export function normalizePhone(raw) {
    if (!raw) return null;
    let s = decodeHtmlEntities(String(raw)).trim().replace(/^tel:/i, '').split(/[;?]/)[0];
    s = s.replace(/(?:ext\.?|x|extension)\s*\d+$/i, '').trim();
    const hasPlus = s.startsWith('+') || s.startsWith('00');
    let digits = s.replace(/\D/g, '');
    if (s.startsWith('00')) digits = digits.slice(2);
    if (digits.length < 7 || digits.length > 15) return null;
    if (/^(\d)\1+$/.test(digits)) return null; // 0000000, 1111111, ...
    if (hasPlus) return `+${digits}`;
    if (digits.length === 10) return `+1${digits}`; // assume NANP for bare 10-digit numbers
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    return digits;
}

function htmlToText(html) {
    return decodeHtmlEntities(
        html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' '),
    ).replace(/\s+/g, ' ');
}

export function extractPhones(html) {
    const found = new Set();
    const decoded = decodeHtmlEntities(html);

    for (const m of decoded.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)) {
        const p = normalizePhone(m[1]);
        if (p) found.add(p);
    }

    const text = htmlToText(html);
    const patterns = [
        // International: +1 415 555 0132 / +44 20 7946 0958 / +49 30 901820
        /\+\d{1,3}[\s().-]\d[\d\s().-]{5,}\d/g,
        // North American: (415) 555-0132 / 415-555-0132 / 415.555.0132 / 1-415-555-0132
        /(?:\+?1[\s.-])?\(\d{3}\)\s*\d{3}[\s.-]\d{4}\b/g,
        /\b(?:\+?1[\s.-])?\d{3}[\s.-]\d{3}[\s.-]\d{4}\b/g,
    ];
    for (const re of patterns) {
        for (const m of text.matchAll(re)) {
            // Skip date-like fragments (2026-12-15) and year ranges.
            if (/^\d{4}-\d{2}-\d{2}$/.test(m[0].trim())) continue;
            const p = normalizePhone(m[0]);
            if (p) found.add(p);
        }
    }
    return [...found].sort();
}

const SOCIAL_RULES = [
    {
        key: 'linkedin',
        hosts: ['linkedin.com'],
        path: /^\/(company|in|school|showcase)\/[^/]+\/?$/i,
    },
    {
        key: 'twitter', // X / Twitter, canonicalised to x.com
        hosts: ['twitter.com', 'x.com'],
        path: /^\/([A-Za-z0-9_]{1,15})\/?$/,
        exclude: ['share', 'intent', 'home', 'explore', 'search', 'login', 'signup', 'i', 'hashtag'],
        canonicalHost: 'x.com',
    },
    {
        key: 'facebook',
        hosts: ['facebook.com', 'fb.com'],
        path: /^\/(?:pages\/)?([A-Za-z0-9.]{3,})\/?$/,
        exclude: ['sharer', 'share', 'plugins', 'dialog', 'login', 'groups', 'events', 'watch', 'profile.php'],
        canonicalHost: 'facebook.com',
    },
    {
        key: 'instagram',
        hosts: ['instagram.com'],
        path: /^\/([A-Za-z0-9._]{1,30})\/?$/,
        exclude: ['p', 'reel', 'reels', 'explore', 'accounts', 'stories', 'direct'],
    },
    {
        key: 'youtube',
        hosts: ['youtube.com'],
        path: /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/?$/i,
    },
    {
        key: 'tiktok',
        hosts: ['tiktok.com'],
        path: /^\/@[^/]+\/?$/,
    },
    {
        key: 'github',
        hosts: ['github.com'],
        path: /^\/([A-Za-z0-9-]{1,39})\/?$/,
        exclude: ['features', 'pricing', 'about', 'login', 'join', 'explore', 'topics', 'marketplace', 'settings', 'orgs', 'sponsors'],
    },
];

export function classifySocialUrl(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch { return null; }
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    for (const rule of SOCIAL_RULES) {
        if (!rule.hosts.includes(host)) continue;
        const m = url.pathname.match(rule.path);
        if (!m) return null;
        const handle = (m[1] || '').toLowerCase();
        if (rule.exclude?.includes(handle)) return null;
        const canonicalHost = rule.canonicalHost || host;
        const path = url.pathname.replace(/\/+$/, '').toLowerCase();
        return { network: rule.key, url: `https://${canonicalHost}${path}` };
    }
    return null;
}

export function extractHrefs(html) {
    const hrefs = [];
    for (const m of decodeHtmlEntities(html).matchAll(HREF_RE)) {
        const href = (m[1] ?? m[2] ?? m[3] ?? '').trim();
        if (href) hrefs.push(href);
    }
    return hrefs;
}

export function extractSocials(html) {
    const socials = {
        linkedin: [], twitter: [], facebook: [], instagram: [],
        youtube: [], tiktok: [], github: [],
    };
    const seen = new Set();
    for (const href of extractHrefs(html)) {
        const hit = classifySocialUrl(href.startsWith('//') ? `https:${href}` : href);
        if (hit && !seen.has(hit.url)) {
            seen.add(hit.url);
            socials[hit.network].push(hit.url);
        }
    }
    for (const key of Object.keys(socials)) socials[key].sort();
    return socials;
}

const CONTACT_PATH_RE = /(contact|get-in-touch|reach-us|about|about-us|our-team|team|people|staff|company|impressum|kontakt)/i;

export function contactScore(pathname) {
    const p = pathname.toLowerCase();
    if (/(^|\/)(contact|contact-us|get-in-touch|reach-us|kontakt)(\/|$|\.)/.test(p)) return 100;
    if (/(^|\/)(about|about-us|our-team|team|people|staff|company|impressum)(\/|$|\.)/.test(p)) return 60;
    if (CONTACT_PATH_RE.test(p)) return 30;
    return 0;
}

function sameSite(a, b) {
    const strip = (h) => h.toLowerCase().replace(/^www\./, '');
    return strip(a.hostname) === strip(b.hostname);
}

/** Same-domain contact/about/team links from a page, best first. */
export function discoverLinks(html, baseUrl) {
    let base;
    try { base = new URL(baseUrl); } catch { return []; }
    const byUrl = new Map();
    for (const href of extractHrefs(html)) {
        if (/^(mailto:|tel:|javascript:|#|data:)/i.test(href)) continue;
        let url;
        try { url = new URL(href, base); } catch { continue; }
        if (!['http:', 'https:'].includes(url.protocol)) continue;
        if (!sameSite(url, base)) continue;
        if (FILE_EXT_RE.test(url.pathname)) continue;
        url.hash = '';
        url.search = '';
        const score = contactScore(url.pathname);
        if (score === 0) continue;
        const key = url.toString().replace(/\/$/, '');
        if (key === base.toString().replace(/\/$/, '')) continue;
        if (!byUrl.has(key) || byUrl.get(key).score < score) {
            byUrl.set(key, { url: url.toString(), score });
        }
    }
    return [...byUrl.values()]
        .sort((a, b) => b.score - a.score || a.url.localeCompare(b.url))
        .map((x) => x.url);
}

/** Parse robots.txt into rules for our agent (falls back to the * group). */
export function parseRobots(text, userAgent = 'website-contact-extractor') {
    const groups = [];
    let current = null;
    for (const rawLine of String(text).split(/\r?\n/)) {
        const line = rawLine.replace(/#.*$/, '').trim();
        if (!line) continue;
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const field = line.slice(0, idx).trim().toLowerCase();
        const value = line.slice(idx + 1).trim();
        if (field === 'user-agent') {
            if (!current || current.rules.length) {
                current = { agents: [], rules: [] };
                groups.push(current);
            }
            current.agents.push(value.toLowerCase());
        } else if (current && (field === 'disallow' || field === 'allow')) {
            if (value) current.rules.push({ type: field, path: value });
        }
    }
    const ua = userAgent.toLowerCase();
    const specific = groups.find((g) => g.agents.some((a) => a !== '*' && ua.includes(a)));
    const star = groups.find((g) => g.agents.includes('*'));
    return (specific || star)?.rules ?? [];
}

function robotsPatternToRegExp(pattern) {
    const anchored = pattern.endsWith('$');
    const body = (anchored ? pattern.slice(0, -1) : pattern)
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
    return new RegExp(`^${body}${anchored ? '$' : ''}`);
}

export function isAllowedByRobots(pathname, rules) {
    let best = null;
    for (const rule of rules) {
        if (robotsPatternToRegExp(rule.path).test(pathname)) {
            // Longest matching pattern wins; Allow wins ties.
            if (!best || rule.path.length > best.path.length
                || (rule.path.length === best.path.length && rule.type === 'allow')) {
                best = rule;
            }
        }
    }
    return !best || best.type === 'allow';
}

export function extractFromHtml(html) {
    return {
        emails: extractEmails(html),
        phones: extractPhones(html),
        socials: extractSocials(html),
    };
}

async function fetchPage(fetchFn, url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetchFn(url, { signal: controller.signal, redirect: 'follow' });
        const status = res?.status ?? 0;
        const ok = res?.ok ?? (status >= 200 && status < 300);
        const finalUrl = res?.url || url;
        let contentType = '';
        try { contentType = res?.headers?.get?.('content-type') || ''; } catch { /* fixture */ }
        const text = ok ? String(await res.text()).slice(0, 2_000_000) : '';
        return { ok, status, finalUrl, contentType, text };
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Scan one site: start page + same-domain contact/about/team pages.
 * opts: { fetchFn, maxPagesPerSite=5, respectRobots=true, timeoutMs=15000,
 *         onPageScanned(url) } — onPageScanned fires per successfully
 * fetched page (the pay-per-event charge hook). robots.txt is not charged.
 */
export async function scrapeSite(rawWebsite, opts = {}) {
    const {
        fetchFn = (...args) => fetch(...args),
        maxPagesPerSite = 5,
        respectRobots = true,
        timeoutMs = 15000,
        onPageScanned = null,
    } = opts;

    const startUrl = normalizeWebsite(rawWebsite);
    const result = {
        website: rawWebsite,
        url: startUrl,
        domain: null,
        status: 'error',
        emails: [],
        phones: [],
        socials: {
            linkedin: [], twitter: [], facebook: [], instagram: [],
            youtube: [], tiktok: [], github: [],
        },
        contactPageUrl: null,
        pagesScanned: 0,
        pages: [],
        errors: [],
    };
    if (!startUrl) {
        result.errors.push(`Invalid website: ${rawWebsite}`);
        return result;
    }
    result.domain = new URL(startUrl).hostname.replace(/^www\./, '');

    let robotsRules = [];
    if (respectRobots) {
        try {
            const robotsUrl = new URL('/robots.txt', startUrl).toString();
            const res = await fetchPage(fetchFn, robotsUrl, timeoutMs);
            if (res.ok) robotsRules = parseRobots(res.text);
        } catch { /* no robots.txt reachable -> allowed */ }
    }
    const allowed = (u) => !respectRobots || isAllowedByRobots(new URL(u).pathname, robotsRules);

    if (!allowed(startUrl)) {
        result.status = 'blocked_by_robots';
        result.errors.push('Start page disallowed by robots.txt');
        return result;
    }

    const emailSet = new Set();
    const phoneSet = new Set();
    const socialSeen = new Set();
    const queue = [startUrl];
    const queued = new Set([startUrl.replace(/\/$/, '')]);
    let contactCandidate = null;

    while (queue.length && result.pagesScanned < maxPagesPerSite) {
        const url = queue.shift();
        if (!allowed(url)) {
            result.pages.push({ url, status: 'blocked_by_robots' });
            continue;
        }
        let page;
        try {
            page = await fetchPage(fetchFn, url, timeoutMs);
        } catch (e) {
            result.pages.push({ url, status: 'fetch_error' });
            result.errors.push(`${url}: ${e.message}`);
            continue;
        }
        if (!page.ok) {
            result.pages.push({ url, status: page.status });
            result.errors.push(`${url}: HTTP ${page.status}`);
            continue;
        }
        if (page.contentType && !/(html|text|xml)/i.test(page.contentType)) {
            result.pages.push({ url, status: 'skipped_non_html' });
            continue;
        }

        result.pagesScanned += 1;
        result.pages.push({ url: page.finalUrl, status: page.status });
        if (onPageScanned) await onPageScanned(page.finalUrl);

        if (!contactCandidate && contactScore(new URL(page.finalUrl).pathname) >= 100) {
            contactCandidate = page.finalUrl;
        }

        const { emails, phones, socials } = extractFromHtml(page.text);
        emails.forEach((e) => emailSet.add(e));
        phones.forEach((p) => phoneSet.add(p));
        for (const [network, urls] of Object.entries(socials)) {
            for (const u of urls) {
                if (!socialSeen.has(u)) {
                    socialSeen.add(u);
                    result.socials[network].push(u);
                }
            }
        }

        for (const link of discoverLinks(page.text, page.finalUrl)) {
            const key = link.replace(/\/$/, '');
            if (!queued.has(key)) {
                queued.add(key);
                queue.push(link);
                if (!contactCandidate && contactScore(new URL(link).pathname) >= 100) {
                    contactCandidate = link;
                }
            }
        }
    }

    result.emails = [...emailSet].sort();
    result.phones = [...phoneSet].sort();
    for (const key of Object.keys(result.socials)) result.socials[key].sort();
    result.contactPageUrl = contactCandidate;
    result.status = result.pagesScanned > 0 ? 'ok' : 'error';
    return result;
}

/** Scan many sites with a small concurrency pool, preserving input order. */
export async function scrapeSites(websites, opts = {}) {
    const { concurrency = 3, onResult = null, ...siteOpts } = opts;
    const results = new Array(websites.length);
    let next = 0;
    const workers = Array.from(
        { length: Math.max(1, Math.min(concurrency, websites.length || 1)) },
        async () => {
            while (next < websites.length) {
                const i = next++;
                results[i] = await scrapeSite(websites[i], siteOpts);
                if (onResult) await onResult(results[i]);
            }
        },
    );
    await Promise.all(workers);
    return results;
}
