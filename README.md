# Website Contact & Social Extractor — Email Extractor, Phone & Social Profile Scraper

Bulk **email extractor** and **contact details scraper** for **lead generation**: give it a list of websites and get back, per site, every public **email address**, **phone number**, and **social media profile URL** (LinkedIn, X/Twitter, Facebook, Instagram, YouTube, TikTok, GitHub) — plus the site's contact page URL.

It scans the start page **and follows same-domain contact / about / team pages** (where contact details usually live), deobfuscates protected emails, normalizes phone numbers, and deduplicates everything into one clean dataset row per website. Export to CSV / Excel / JSON, or pipe results into your CRM, Clay, Make, n8n, or Zapier workflow via the Apify API.

## Quickstart

1. Add websites — bare domains, full URLs, or even emails are normalized automatically: `acme.com`, `https://acme.com/about`, `user@acme.com`.
2. Set **max pages per site** (default 5: start page + contact/about/team pages).
3. Run. One dataset item per website comes back with emails, phones, and social profiles.

## What it extracts

| Data | How |
|---|---|
| **Email addresses** | Plain text, `mailto:` links, obfuscated forms (`name [at] domain [dot] com`, `(at)/(dot)`, `name at domain dot com`), HTML entities, and **Cloudflare email-protection** (`data-cfemail`) decoding. Placeholder/junk addresses (`your@domain.com`, image filenames, Sentry/Wix internals) are filtered out. |
| **Phone numbers** | `tel:` links plus international and North-American patterns in page text, normalized to `+<country><number>` form (e.g. `+14155550132`). |
| **Social profiles** | LinkedIn (company/in/school), X/Twitter, Facebook, Instagram, YouTube (`@handle`/channel/c/user), TikTok, GitHub — canonicalized and deduplicated; share/intent/plugin links are excluded. |
| **Contact page URL** | The same-domain contact page discovered/scanned, if any. |
| **Pages scanned** | Count and per-page status, so you can audit exactly what was fetched. |

## Input

```json
{
  "websites": ["acme.com", "https://startup.io", "user@agency.co"],
  "maxPagesPerSite": 5,
  "respectRobots": true,
  "timeoutMs": 15000,
  "concurrency": 3
}
```

| Field | Default | Meaning |
|---|---|---|
| `websites` | — (required) | URLs or domains to scan |
| `maxPagesPerSite` | 5 | Start page + same-domain contact/about/team pages (1–20) |
| `respectRobots` | true | Skip pages disallowed by the site's `robots.txt` |
| `timeoutMs` | 15000 | Per-page fetch timeout |
| `concurrency` | 3 | Websites scanned in parallel (pages within a site are sequential) |

## Output (one dataset item per website)

```json
{
  "website": "acme.com",
  "url": "https://acme.com/",
  "domain": "acme.com",
  "status": "ok",
  "emails": ["hello@acme.com", "press@acme.com", "sales@acme.com"],
  "phones": ["+14155550132"],
  "socials": {
    "linkedin": ["https://linkedin.com/company/acme"],
    "twitter": ["https://x.com/acmehq"],
    "facebook": [],
    "instagram": ["https://instagram.com/acme"],
    "youtube": [],
    "tiktok": [],
    "github": ["https://github.com/acme-inc"]
  },
  "contactPageUrl": "https://acme.com/contact",
  "pagesScanned": 3,
  "pages": [
    { "url": "https://acme.com/", "status": 200 },
    { "url": "https://acme.com/contact", "status": 200 },
    { "url": "https://acme.com/about", "status": 200 }
  ],
  "errors": []
}
```

`status` is `ok`, `blocked_by_robots` (start page disallowed by robots.txt), or `error` (unreachable/invalid — see `errors`).

## Use cases

- **Lead generation / B2B outreach**: turn a list of company domains into contactable emails, phone numbers, and LinkedIn/social profiles for sales prospecting.
- **Lead enrichment**: enrich CRM records, Clay/Make/n8n pipelines, or agency client lists with verified public contact channels.
- **Market & competitor research**: map how companies in a niche present contact options and which social networks they are active on.
- **Directory building**: build local-business or industry directories with phone, email, and social links at scale.
- **Recruiting & partnerships**: find company contact pages and social profiles before outreach.

## Pricing

Pay per page scanned — no subscription, no per-seat fees. A typical site scan is 3–5 pages, so enriching 1,000 companies costs roughly **$2–3.50** on the Free plan, less on paid plans:

| Apify plan | Price per 1,000 pages scanned |
|---|---|
| Free | **$0.70** |
| Bronze | **$0.60** |
| Silver | **$0.52** |
| Gold | **$0.45** |

That is well under comparable contact-info scrapers in the Store (e.g. $2.00/1k pages on Free, $1.05 on Gold; another at $0.80/1k) — same job, a fraction of the cost. You are only charged for pages successfully fetched; robots.txt checks and failed pages are free.

## FAQ

**Does it find emails hidden behind Cloudflare email protection?**
Yes — `data-cfemail` attributes and `/cdn-cgi/l/email-protection#…` links are decoded. Bracket-obfuscated addresses (`name [at] domain [dot] com`) are also deobfuscated.

**Which pages does it scan?**
The URL you provide, plus same-domain links whose path looks like contact/about/team/people/company pages, up to `maxPagesPerSite`. Contact pages are scanned first. It does not crawl the whole site.

**Can I scan 10,000 websites in one run?**
Yes. Websites are scanned in parallel (`concurrency`), duplicates are removed, and results stream into the dataset as each site finishes.

**Does it verify that emails are deliverable?**
No — it extracts addresses exactly as published on the site. Pair it with an email-verification / domain-health check before sending campaigns.

**What if a site shows no emails?**
The address may only appear after JavaScript rendering, behind a contact form, or in an image — see limitations below. `pagesScanned` and `pages` show what was actually fetched.

## Honest limitations & responsible use

- **No JavaScript rendering.** Pages are fetched as static HTML. Contact details injected by client-side scripts, or hidden behind forms/logins, may be missed. Most company contact/about pages are server-rendered, but heavily JS-driven sites can return fewer results.
- **Public pages only.** The Actor only fetches public pages on the websites **you** provide. It does not log in, submit forms, or bypass access controls, paywalls, or anti-bot measures.
- **robots.txt & terms.** `respectRobots` is on by default; pages a site disallows are skipped. You are responsible for ensuring your use complies with each site's terms of service and applicable law.
- **Privacy / GDPR.** Extracted emails and phone numbers are personal data when they identify individuals. Only collect and use them with a lawful basis (e.g. legitimate interest with proper balancing, or consent), honor opt-outs, and do not use this Actor for spam or unsolicited bulk messaging that violates GDPR, CAN-SPAM, PECR, or local equivalents. Prefer generic role addresses (`info@`, `sales@`) where possible.
- **Accuracy.** Phone normalization assumes North-American format for bare 10-digit numbers; unusual formats may be returned as raw digits or missed. Social links are taken as published — a site can link to a profile it does not own.
