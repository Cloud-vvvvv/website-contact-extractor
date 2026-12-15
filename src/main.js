import { Actor, log } from 'apify';
import { normalizeWebsite, scrapeSites } from './extractor.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const rawWebsites = input.websites || [];
const websites = [...new Set(rawWebsites.map(normalizeWebsite).filter(Boolean))];
const invalid = rawWebsites.filter((w) => !normalizeWebsite(w));
if (invalid.length) log.warning(`Skipped ${invalid.length} invalid entries: ${invalid.slice(0, 5).join(', ')}`);
if (!websites.length) throw new Error('No valid websites in input. Provide e.g. ["example.com", "https://company.com"].');

const timeoutMs = input.timeoutMs ?? 15000;
const userAgent = 'Mozilla/5.0 (compatible; WebsiteContactExtractor/0.1; +https://apify.com)';

// Only public pages the user provides are fetched; robots.txt is respected
// by default. No login, no form submission, no JavaScript rendering.
const fetchFn = (url, opts = {}) => fetch(url, {
    ...opts,
    headers: { 'user-agent': userAgent, accept: 'text/html,application/xhtml+xml,text/plain' },
});

log.info(`Scanning ${websites.length} website(s), up to ${input.maxPagesPerSite ?? 5} page(s) each...`);
await scrapeSites(websites, {
    fetchFn,
    maxPagesPerSite: Math.min(Math.max(input.maxPagesPerSite ?? 5, 1), 20),
    respectRobots: input.respectRobots ?? true,
    timeoutMs,
    concurrency: Math.min(input.concurrency ?? 3, 10),
    // Pay-per-event: one charge per page successfully fetched. The event
    // name must match the Monetization settings in Apify Console.
    onPageScanned: async () => {
        try { await Actor.charge({ eventName: 'page-scanned' }); }
        catch (e) { log.warning(`Charge failed (event not configured?): ${e.message}`); }
    },
    onResult: async (result) => {
        await Actor.pushData(result);
        log.info(`${result.domain}: ${result.status}, ${result.pagesScanned} page(s), `
            + `${result.emails.length} email(s), ${result.phones.length} phone(s)`);
    },
});

await Actor.exit();
