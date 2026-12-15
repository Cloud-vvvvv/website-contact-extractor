import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeWebsite, extractEmails, extractPhones, normalizePhone,
    extractSocials, classifySocialUrl, discoverLinks,
    parseRobots, isAllowedByRobots, decodeCloudflareEmail, scrapeSite,
} from '../src/extractor.js';

test('normalizeWebsite handles domains, URLs, emails, junk', () => {
    assert.equal(normalizeWebsite('company.com'), 'https://company.com/');
    assert.equal(normalizeWebsite('https://www.company.io/about'), 'https://www.company.io/about');
    assert.equal(normalizeWebsite('User@Example.COM'), 'https://example.com/');
    assert.equal(normalizeWebsite('not a domain'), null);
    assert.equal(normalizeWebsite(''), null);
    assert.equal(normalizeWebsite(null), null);
});

test('extractEmails: plain, mailto, dedupe, junk filtering', () => {
    const html = `
        <a href="mailto:Sales@Acme.com?subject=Hi">mail</a>
        <p>Reach hello@acme.com or SALES@acme.com.</p>
        <img src="icon@2x.png">
        <p>Template: your@domain.com, name@example.com, x@sentry.wixpress.com</p>`;
    assert.deepEqual(extractEmails(html), ['hello@acme.com', 'sales@acme.com']);
});

test('extractEmails: obfuscated [at]/[dot], (at)/(dot), spaced at/dot', () => {
    const html = `<p>info [at] acme [dot] com</p>
        <p>support(at)acme(dot)co(dot)uk</p>
        <p>press at acme dot io</p>
        <p>meet at noon dot tomorrow</p>`;
    assert.deepEqual(extractEmails(html), [
        'info@acme.com', 'press@acme.io', 'support@acme.co.uk',
    ]);
});

test('extractEmails: HTML entities', () => {
    assert.deepEqual(
        extractEmails('<p>team&#64;acme&#46;com</p>'),
        ['team@acme.com'],
    );
});

function cloudflareEncode(email, key = 0x2a) {
    let hex = key.toString(16).padStart(2, '0');
    for (const ch of email) hex += (ch.charCodeAt(0) ^ key).toString(16).padStart(2, '0');
    return hex;
}

test('Cloudflare email-protection decoding (data-cfemail and href)', () => {
    const hex = cloudflareEncode('hello@acme.com');
    assert.equal(decodeCloudflareEmail(hex), 'hello@acme.com');
    assert.equal(decodeCloudflareEmail('zzzz'), null);
    const html = `<a href="/cdn-cgi/l/email-protection#${hex}"><span data-cfemail="${hex}">[email protected]</span></a>`;
    assert.deepEqual(extractEmails(html), ['hello@acme.com']);
});

test('normalizePhone normalizes intl, NANP, extensions; rejects junk', () => {
    assert.equal(normalizePhone('+1 (415) 555-0132'), '+14155550132');
    assert.equal(normalizePhone('(415) 555-0132'), '+14155550132');
    assert.equal(normalizePhone('415.555.0132'), '+14155550132');
    assert.equal(normalizePhone('0044 20 7946 0958'), '+442079460958');
    assert.equal(normalizePhone('tel:+49-30-901820'), '+4930901820');
    assert.equal(normalizePhone('12345'), null);
    assert.equal(normalizePhone('0000000000'), null);
});

test('extractPhones: tel links + text patterns, deduped', () => {
    const html = `<a href="tel:+14155550132">call</a>
        <p>Office: (415) 555-0132, London +44 20 7946 0958</p>
        <p>Founded 2026-12-15, order 1234567</p>`;
    assert.deepEqual(extractPhones(html), ['+14155550132', '+442079460958']);
});

test('classifySocialUrl: networks, canonicalisation, share-link exclusion', () => {
    assert.deepEqual(
        classifySocialUrl('https://www.linkedin.com/company/acme/?trk=1'),
        { network: 'linkedin', url: 'https://linkedin.com/company/acme' },
    );
    assert.deepEqual(
        classifySocialUrl('https://twitter.com/AcmeHQ'),
        { network: 'twitter', url: 'https://x.com/acmehq' },
    );
    assert.equal(classifySocialUrl('https://twitter.com/share?url=x'), null);
    assert.equal(classifySocialUrl('https://www.facebook.com/sharer/sharer.php'), null);
    assert.equal(classifySocialUrl('https://instagram.com/p/ABC123/'), null);
    assert.deepEqual(
        classifySocialUrl('https://www.youtube.com/@Acme'),
        { network: 'youtube', url: 'https://youtube.com/@acme' },
    );
    assert.deepEqual(
        classifySocialUrl('https://www.tiktok.com/@acme'),
        { network: 'tiktok', url: 'https://tiktok.com/@acme' },
    );
    assert.deepEqual(
        classifySocialUrl('https://github.com/Acme-Inc'),
        { network: 'github', url: 'https://github.com/acme-inc' },
    );
    assert.equal(classifySocialUrl('https://github.com/features/actions'), null);
    assert.equal(classifySocialUrl('https://acme.com/about'), null);
});

test('extractSocials groups and dedupes across www/non-www', () => {
    const html = `<a href="https://linkedin.com/company/acme">in</a>
        <a href="https://www.linkedin.com/company/acme/">in2</a>
        <a href="//instagram.com/acme">ig</a>
        <a href="https://facebook.com/acmehq">fb</a>`;
    const s = extractSocials(html);
    assert.deepEqual(s.linkedin, ['https://linkedin.com/company/acme']);
    assert.deepEqual(s.instagram, ['https://instagram.com/acme']);
    assert.deepEqual(s.facebook, ['https://facebook.com/acmehq']);
    assert.deepEqual(s.github, []);
});

test('discoverLinks: same-domain contact/about/team only, contact first', () => {
    const html = `<a href="/about">About</a>
        <a href="/contact-us">Contact</a>
        <a href="https://other.com/contact">External</a>
        <a href="/pricing">Pricing</a>
        <a href="/team">Team</a>
        <a href="/contact-us#form">Contact again</a>
        <a href="mailto:hi@acme.com">mail</a>
        <a href="/files/contact.pdf">pdf</a>`;
    assert.deepEqual(discoverLinks(html, 'https://acme.com/'), [
        'https://acme.com/contact-us',
        'https://acme.com/about',
        'https://acme.com/team',
    ]);
});

test('robots parsing: groups, longest match, allow wins, wildcards', () => {
    const rules = parseRobots(`
        User-agent: *
        Disallow: /private/
        Allow: /private/public
        Disallow: /*.pdf$
        User-agent: googlebot
        Disallow: /`);
    assert.equal(isAllowedByRobots('/', rules), true);
    assert.equal(isAllowedByRobots('/private/secret', rules), false);
    assert.equal(isAllowedByRobots('/private/public/page', rules), true);
    assert.equal(isAllowedByRobots('/files/brochure.pdf', rules), false);
    assert.equal(isAllowedByRobots('/contact', rules), true);
    assert.deepEqual(parseRobots(''), []);
});

// --- scrapeSite with injected fetch fixtures (no network) ---

function fixtureFetch(pages) {
    return async (url) => {
        const key = url.replace(/\/$/, '') || url;
        const hit = pages[url] ?? pages[key];
        if (!hit) return { ok: false, status: 404, url, text: async () => 'not found' };
        return {
            ok: true, status: 200, url,
            headers: { get: () => 'text/html; charset=utf-8' },
            text: async () => hit,
        };
    };
}

const SITE = {
    'https://acme.com/robots.txt': 'User-agent: *\nDisallow: /admin/',
    'https://acme.com': `<html><body>
        <a href="/contact">Contact</a><a href="/about">About</a>
        <a href="https://linkedin.com/company/acme">LinkedIn</a>
        <p>hello@acme.com</p></body></html>`,
    'https://acme.com/contact': `<html><body>
        <p>sales [at] acme [dot] com</p>
        <a href="tel:+14155550132">+1 415 555 0132</a>
        <a href="https://x.com/acmehq">X</a></body></html>`,
    'https://acme.com/about': `<html><body>
        <p>hello@acme.com, press@acme.com</p>
        <a href="https://github.com/acme-inc">GitHub</a></body></html>`,
};

test('scrapeSite follows contact/about, merges + dedupes, charges per page', async () => {
    let charged = 0;
    const r = await scrapeSite('acme.com', {
        fetchFn: fixtureFetch(SITE),
        maxPagesPerSite: 5,
        onPageScanned: async () => { charged += 1; },
    });
    assert.equal(r.status, 'ok');
    assert.equal(r.domain, 'acme.com');
    assert.equal(r.pagesScanned, 3);
    assert.equal(charged, 3); // robots.txt is not charged
    assert.deepEqual(r.emails, ['hello@acme.com', 'press@acme.com', 'sales@acme.com']);
    assert.deepEqual(r.phones, ['+14155550132']);
    assert.deepEqual(r.socials.linkedin, ['https://linkedin.com/company/acme']);
    assert.deepEqual(r.socials.twitter, ['https://x.com/acmehq']);
    assert.deepEqual(r.socials.github, ['https://github.com/acme-inc']);
    assert.equal(r.contactPageUrl, 'https://acme.com/contact');
});

test('scrapeSite respects maxPagesPerSite', async () => {
    const r = await scrapeSite('acme.com', {
        fetchFn: fixtureFetch(SITE), maxPagesPerSite: 1,
    });
    assert.equal(r.pagesScanned, 1);
    assert.deepEqual(r.emails, ['hello@acme.com']);
    // Contact link was discovered even though not scanned.
    assert.equal(r.contactPageUrl, 'https://acme.com/contact');
});

test('scrapeSite honours robots.txt, and respectRobots=false bypasses it', async () => {
    const pages = {
        'https://acme.com/robots.txt': 'User-agent: *\nDisallow: /',
        'https://acme.com': '<p>hello@acme.com</p>',
    };
    const blocked = await scrapeSite('acme.com', { fetchFn: fixtureFetch(pages) });
    assert.equal(blocked.status, 'blocked_by_robots');
    assert.equal(blocked.pagesScanned, 0);
    assert.deepEqual(blocked.emails, []);

    const allowed = await scrapeSite('acme.com', {
        fetchFn: fixtureFetch(pages), respectRobots: false,
    });
    assert.equal(allowed.status, 'ok');
    assert.deepEqual(allowed.emails, ['hello@acme.com']);
});

test('scrapeSite reports fetch failure and invalid input without throwing', async () => {
    const failing = async () => { throw new Error('ECONNREFUSED'); };
    const r = await scrapeSite('down.example.com', { fetchFn: failing });
    assert.equal(r.status, 'error');
    assert.equal(r.pagesScanned, 0);
    assert.ok(r.errors.length >= 1);

    const bad = await scrapeSite('not a domain', { fetchFn: failing });
    assert.equal(bad.status, 'error');
    assert.equal(bad.url, null);
});
