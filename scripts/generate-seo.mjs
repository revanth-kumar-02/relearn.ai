import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEO_CONTENT_PAGES } from '../src/content/seo/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const SITE_URL = 'https://relearn-ai.netlify.app';
const BRAND_NAME = 'Relearn.ai';
const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;
const OG_IMAGE_ALT = 'Relearn.ai — Learn by building. Structured paths that stick.';
const OG_LOCALE = 'en_US';
const GOOGLE_SITE_VERIFICATION = '98Fw7qjdpYWyp7WvlnkAwOrbLNfLaGxw29FsJgM8CMw';
const LAST_MOD_HOME = '2026-12-28';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonLd(data) {
  return JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
}

const SHARED_CSS = `
:root {
  --bg: #ffffff;
  --surface: #f7f9fc;
  --surface-elevated: #ffffff;
  --border: #dce4ee;
  --border-strong: #c5d1e0;
  --ink: #17212b;
  --text: #3f4d5e;
  --muted: #64748b;
  --accent: #0866e8;
  --accent-hover: #064fb7;
  --accent-soft: #eef4ff;
  --code-bg: #0f141b;
  --code-ink: #e6edf5;
  --code-border: #222b36;
  --radius: 10px;
  --max-w: 1080px;
  --content-w: 760px;
}
html.dark {
  --bg: #09090b;
  --surface: #121214;
  --surface-elevated: #18181b;
  --border: #27272a;
  --border-strong: #3f3f46;
  --ink: #f4f4f5;
  --text: #d4d4d8;
  --muted: #a1a1aa;
  --accent: #3b82f6;
  --accent-hover: #60a5fa;
  --accent-soft: rgba(59, 130, 246, 0.14);
  --code-bg: #0e1014;
  --code-ink: #e4e4e7;
  --code-border: #27272a;
}
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  font-family: 'Lexend', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: var(--bg);
  color: var(--ink);
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
a:focus-visible, button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 4px;
}
.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 100;
  background: var(--accent);
  color: #fff;
  padding: 10px 16px;
  font-weight: 600;
}
.skip-link:focus { left: 12px; top: 12px; }

.site-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: color-mix(in srgb, var(--bg) 92%, transparent);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
}
.header-inner {
  max-width: var(--max-w);
  margin: 0 auto;
  padding: 0 20px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--ink);
  font-weight: 700;
  font-size: 18px;
  letter-spacing: -0.02em;
  white-space: nowrap;
}
.brand:hover { text-decoration: none; }
.brand img {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  display: block;
}
.nav-links {
  display: flex;
  align-items: center;
  gap: 20px;
  overflow-x: auto;
  scrollbar-width: none;
}
.nav-links::-webkit-scrollbar { display: none; }
.nav-links a {
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
}
.nav-links a:hover, .nav-links a[aria-current="page"] {
  color: var(--accent);
  text-decoration: none;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.theme-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  transition: border-color 120ms ease, transform 120ms ease;
}
.theme-btn:hover { border-color: var(--border-strong); }
.theme-btn:active { transform: translateY(1px); }
.btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 15px;
  border-radius: 8px;
  background: var(--accent);
  color: #fff !important;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  border: 1px solid transparent;
  transition: background 120ms ease, transform 120ms ease;
}
.btn-primary:hover { background: var(--accent-hover); text-decoration: none; }
.btn-primary:active { transform: translateY(1px); }
.btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 15px;
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink) !important;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  border: 1px solid var(--border);
  transition: border-color 120ms ease, transform 120ms ease;
}
.btn-secondary:hover { border-color: var(--border-strong); text-decoration: none; }
.btn-secondary:active { transform: translateY(1px); }

.page-wrap {
  max-width: var(--max-w);
  margin: 0 auto;
  padding: 32px 20px 72px;
}
.breadcrumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 24px;
}
.breadcrumbs a { color: var(--muted); }
.breadcrumbs a:hover { color: var(--accent); }
.breadcrumbs span[aria-current="page"] { color: var(--ink); font-weight: 500; }

.article-hero {
  max-width: var(--content-w);
  margin-bottom: 36px;
}
.eyebrow {
  display: inline-block;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--accent);
  margin-bottom: 10px;
}
h1 {
  margin: 0 0 14px;
  font-size: clamp(2rem, 4vw, 2.75rem);
  line-height: 1.15;
  letter-spacing: -0.025em;
  color: var(--ink);
}
.lead {
  margin: 0 0 18px;
  font-size: 17px;
  line-height: 1.65;
  color: var(--text);
}
.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
  font-size: 13px;
  color: var(--muted);
}

.layout-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  gap: 48px;
  align-items: start;
}
.article-body { min-width: 0; max-width: var(--content-w); }
.toc-card {
  position: sticky;
  top: 84px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.toc-card h2 {
  margin: 0 0 12px;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
}
.toc-card ol {
  margin: 0;
  padding-left: 0;
  list-style: none;
  display: grid;
  gap: 8px;
  font-size: 13px;
}
.toc-card a { color: var(--text); }
.toc-card a:hover { color: var(--accent); }

.highlights-box {
  margin: 0 0 36px;
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius);
  background: var(--surface);
}
.highlights-box h2 {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}
.highlights-box ul {
  margin: 0;
  padding-left: 18px;
  color: var(--text);
  display: grid;
  gap: 6px;
  font-size: 15px;
}

.guide-section {
  margin-bottom: 42px;
  scroll-margin-top: 84px;
}
.guide-section h2 {
  margin: 0 0 12px;
  font-size: 1.45rem;
  line-height: 1.25;
  letter-spacing: -0.015em;
  color: var(--ink);
}
.guide-section p {
  margin: 0 0 14px;
  color: var(--text);
  font-size: 15.5px;
}
.guide-section ul, .guide-section ol {
  margin: 0 0 16px;
  padding-left: 22px;
  color: var(--text);
  display: grid;
  gap: 8px;
  font-size: 15.5px;
}

.code-card {
  margin: 18px 0;
  border-radius: var(--radius);
  border: 1px solid var(--code-border);
  background: var(--code-bg);
  overflow: hidden;
  max-width: 100%;
}
.code-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--code-border);
  font-size: 12px;
  color: #9aa6b8;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
.code-card pre {
  margin: 0;
  padding: 16px;
  overflow-x: auto;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--code-ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
.code-explanation {
  margin: 8px 0 0;
  font-size: 13.5px;
  color: var(--muted);
}

.table-wrap {
  margin: 18px 0;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-elevated);
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  text-align: left;
  min-width: 480px;
}
caption {
  caption-side: top;
  text-align: left;
  padding: 12px 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
th, td {
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
tr:last-child td { border-bottom: 0; }
th { font-weight: 600; color: var(--ink); background: var(--surface); }
td { color: var(--text); }

.callout {
  margin: 18px 0;
  padding: 14px 18px;
  border-radius: var(--radius);
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
  color: var(--ink);
  font-size: 14.5px;
}
.callout strong { color: var(--accent); margin-right: 6px; }

.faq-section { margin: 44px 0; }
.faq-section h2 { font-size: 1.4rem; margin: 0 0 16px; }
.faq-item {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  padding: 16px 18px;
  margin-bottom: 12px;
}
.faq-item h3 { margin: 0 0 6px; font-size: 15.5px; color: var(--ink); }
.faq-item p { margin: 0; font-size: 14.5px; color: var(--text); }

.related-section {
  margin-top: 52px;
  padding-top: 32px;
  border-top: 1px solid var(--border);
}
.related-section h2 { margin: 0 0 18px; font-size: 1.35rem; }
.link-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 14px;
}
.link-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--ink);
  transition: border-color 120ms ease, transform 120ms ease;
}
.link-card:hover {
  border-color: var(--accent);
  text-decoration: none;
  transform: translateY(-1px);
}
.link-card-tag {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--accent);
}
.link-card-title { font-size: 15px; font-weight: 600; color: var(--ink); }
.link-card-desc { font-size: 13.5px; color: var(--text); line-height: 1.5; }

.cta-panel {
  margin-top: 44px;
  padding: 28px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.cta-panel h2 { margin: 0 0 6px; font-size: 1.3rem; color: var(--ink); }
.cta-panel p { margin: 0; color: var(--text); max-width: 540px; font-size: 14.5px; }
.cta-actions { display: flex; flex-wrap: wrap; gap: 10px; }

.site-footer {
  border-top: 1px solid var(--border);
  background: var(--surface);
}
.footer-inner {
  max-width: var(--max-w);
  margin: 0 auto;
  padding: 28px 20px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  font-size: 13.5px;
  color: var(--muted);
}
.footer-nav { display: flex; flex-wrap: wrap; gap: 18px; }
.footer-nav a { color: var(--text); }
.footer-nav a:hover { color: var(--accent); }

.notfound-wrap {
  max-width: 620px;
  margin: 72px auto;
  padding: 0 20px 72px;
  text-align: center;
}
.notfound-code {
  font-size: 4rem;
  font-weight: 700;
  letter-spacing: -0.04em;
  color: var(--accent);
  line-height: 1;
  margin-bottom: 12px;
}

@media (max-width: 900px) {
  .layout-grid { grid-template-columns: 1fr; gap: 28px; }
  .toc-card { position: static; order: -1; }
}
@media (max-width: 640px) {
  .header-inner { padding: 0 14px; }
  .nav-links { display: none; }
  .page-wrap { padding: 22px 16px 56px; }
  .cta-panel { padding: 20px; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  * { transition-duration: 0.01ms !important; }
}
`;

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('relearn_theme');var d=t==='dark'||((!t||t==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

const THEME_TOGGLE_SCRIPT = `(function(){var btn=document.getElementById('rl-theme-toggle');if(!btn)return;btn.addEventListener('click',function(){var isDark=document.documentElement.classList.toggle('dark');try{localStorage.setItem('relearn_theme',isDark?'dark':'light');}catch(e){}btn.setAttribute('aria-pressed',String(isDark));});btn.setAttribute('aria-pressed',String(document.documentElement.classList.contains('dark')));})();`;

const PRIMARY_NAV = [
  { label: 'Guides', href: '/learn/' },
  { label: 'Flutter', href: '/learn/flutter/' },
  { label: 'Dart', href: '/learn/dart/' },
  { label: 'Rust', href: '/learn/rust/' },
  { label: 'Roadmaps', href: '/roadmaps/' },
  { label: 'Projects', href: '/projects/' },
  { label: 'Resources', href: '/resources/' },
];

function renderHeader(currentPath) {
  const navHtml = PRIMARY_NAV.map((item) => {
    const active = currentPath === item.href ? ' aria-current="page"' : '';
    return `<a href="${escapeHtml(item.href)}"${active}>${escapeHtml(item.label)}</a>`;
  }).join('\n        ');

  return `<header class="site-header">
    <div class="header-inner">
      <a class="brand" href="/" aria-label="Relearn.ai home">
        <img src="/logo.png" width="28" height="28" alt="Relearn.ai logo" />
        <span>${BRAND_NAME}</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        ${navHtml}
      </nav>
      <div class="header-actions">
        <button id="rl-theme-toggle" class="theme-btn" type="button" aria-label="Toggle color theme" title="Toggle theme">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4"></circle>
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
          </svg>
        </button>
        <a class="btn-primary" href="/#/signup">Open App</a>
      </div>
    </div>
  </header>`;
}

function renderFooter() {
  return `<footer class="site-footer">
    <div class="footer-inner">
      <span>&copy; ${BRAND_NAME} &mdash; Structured learning that sticks.</span>
      <nav class="footer-nav" aria-label="Footer">
        <a href="/">Home</a>
        <a href="/learn/">Guides</a>
        <a href="/learn/concepts/">Concepts</a>
        <a href="/roadmaps/">Roadmaps</a>
        <a href="/projects/">Projects</a>
        <a href="/resources/">Resources</a>
        <a href="/#/login">Sign in</a>
      </nav>
    </div>
  </footer>`;
}

function buildPageJsonLd(page) {
  const canonicalUrl = `${SITE_URL}${page.path}`;
  const mainEntity = {
    '@type': page.schemaType,
    '@id': `${canonicalUrl}#main`,
    url: canonicalUrl,
    name: page.title,
    headline: page.h1,
    description: page.description,
    inLanguage: 'en-US',
    datePublished: page.datePublished,
    dateModified: page.dateModified,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    publisher: { '@id': `${SITE_URL}/#organization` },
  };

  if (page.schemaType === 'TechArticle' || page.schemaType === 'LearningResource') {
    mainEntity.educationalLevel = page.level || 'All levels';
    mainEntity.image = OG_IMAGE_URL;
  }

  const graph = [
    mainEntity,
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumbs`,
      itemListElement: page.breadcrumbs.map((crumb, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: crumb.name,
        item: `${SITE_URL}${crumb.path}`,
      })),
    },
  ];

  if (page.faqs && page.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: page.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function renderSection(section) {
  const paragraphs = section.paragraphs
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('\n          ');

  const bullets = section.bullets
    ? `<ul>${section.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
    : '';

  const steps = section.steps
    ? `<ol>${section.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
    : '';

  const codeHtml = section.codeExample
    ? `<figure class="code-card">
            <figcaption class="code-card-head">
              <span>${escapeHtml(section.codeExample.title)}</span>
              <span>${escapeHtml(section.codeExample.language)}</span>
            </figcaption>
            <pre><code class="language-${escapeHtml(section.codeExample.language)}">${escapeHtml(section.codeExample.code)}</code></pre>
          </figure>${
            section.codeExample.explanation
              ? `<p class="code-explanation">${escapeHtml(section.codeExample.explanation)}</p>`
              : ''
          }`
    : '';

  const tableHtml = section.table
    ? `<div class="table-wrap">
            <table>
              ${section.table.caption ? `<caption>${escapeHtml(section.table.caption)}</caption>` : ''}
              <thead>
                <tr>${section.table.headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr>
              </thead>
              <tbody>
                ${section.table.rows
                  .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
                  .join('\n                ')}
              </tbody>
            </table>
          </div>`
    : '';

  const calloutHtml = section.callout
    ? `<aside class="callout"><strong>${escapeHtml(section.callout.label)}:</strong>${escapeHtml(section.callout.text)}</aside>`
    : '';

  return `<section class="guide-section" id="${escapeHtml(section.id)}">
          <h2>${escapeHtml(section.heading)}</h2>
          ${paragraphs}
          ${bullets}
          ${steps}
          ${codeHtml}
          ${tableHtml}
          ${calloutHtml}
        </section>`;
}

function renderContentPage(page) {
  const canonicalUrl = `${SITE_URL}${page.path}`;
  const ogType = page.schemaType === 'TechArticle' ? 'article' : 'website';
  const jsonLd = buildPageJsonLd(page);

  const breadcrumbsHtml = page.breadcrumbs
    .map((crumb, idx) => {
      const isLast = idx === page.breadcrumbs.length - 1;
      if (isLast) {
        return `<span aria-current="page">${escapeHtml(crumb.name)}</span>`;
      }
      return `<a href="${escapeHtml(crumb.path)}">${escapeHtml(crumb.name)}</a><span aria-hidden="true">/</span>`;
    })
    .join(' ');

  const highlightsHtml =
    page.highlights && page.highlights.length > 0
      ? `<aside class="highlights-box" aria-label="Key takeaways">
          <h2>Key takeaways</h2>
          <ul>${page.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>
        </aside>`
      : '';

  const tocHtml = page.sections
    .map((s) => `<li><a href="#${escapeHtml(s.id)}">${escapeHtml(s.heading)}</a></li>`)
    .join('\n            ');

  const sectionsHtml = page.sections.map(renderSection).join('\n        ');

  const faqsHtml =
    page.faqs && page.faqs.length > 0
      ? `<section class="faq-section" id="faq">
          <h2>Frequently asked questions</h2>
          ${page.faqs
            .map(
              (f) => `<div class="faq-item">
            <h3>${escapeHtml(f.question)}</h3>
            <p>${escapeHtml(f.answer)}</p>
          </div>`
            )
            .join('\n          ')}
        </section>`
      : '';

  const relatedHtml = page.relatedLinks
    .map(
      (link) => `<a class="link-card" href="${escapeHtml(link.href)}">
            ${link.tag ? `<span class="link-card-tag">${escapeHtml(link.tag)}</span>` : ''}
            <span class="link-card-title">${escapeHtml(link.label)}</span>
            <span class="link-card-desc">${escapeHtml(link.description)}</span>
          </a>`
    )
    .join('\n          ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <script>${THEME_INIT_SCRIPT}</script>
  <meta name="google-site-verification" content="${GOOGLE_SITE_VERIFICATION}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0" />
  <meta name="theme-color" content="#13a4ec" />
  <meta name="robots" content="index, follow" />
  <meta name="description" content="${escapeHtml(page.description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="${ogType}" />
  <meta property="og:locale" content="${OG_LOCALE}" />
  <meta property="og:site_name" content="${BRAND_NAME}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(page.title)}" />
  <meta property="og:description" content="${escapeHtml(page.description)}" />
  <meta property="og:image" content="${OG_IMAGE_URL}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(page.title)}" />
  <meta name="twitter:description" content="${escapeHtml(page.description)}" />
  <meta name="twitter:image" content="${OG_IMAGE_URL}" />
  <meta name="twitter:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />
  <title>${escapeHtml(page.title)}</title>
  <link rel="icon" type="image/png" href="/logo.png" />
  <link rel="apple-touch-icon" href="/logo.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Lexend:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <script type="application/ld+json">${escapeJsonLd(jsonLd)}</script>
  <style>${SHARED_CSS}</style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  ${renderHeader(page.path)}
  <main id="main-content" class="page-wrap">
    <nav class="breadcrumbs" aria-label="Breadcrumb">${breadcrumbsHtml}</nav>
    <article>
      <div class="article-hero">
        <span class="eyebrow">${escapeHtml(page.eyebrow)}</span>
        <h1>${escapeHtml(page.h1)}</h1>
        <p class="lead">${escapeHtml(page.lead)}</p>
        <div class="meta-row">
          ${page.level ? `<span>Level: ${escapeHtml(page.level)}</span>` : ''}
          ${page.readingTime ? `<span>${escapeHtml(page.readingTime)}</span>` : ''}
          <span>Updated <time datetime="${escapeHtml(page.dateModified)}">${escapeHtml(page.dateModified)}</time></span>
        </div>
      </div>

      <div class="layout-grid">
        <div class="article-body">
          ${highlightsHtml}
          ${sectionsHtml}
          ${faqsHtml}
        </div>
        <aside class="toc-card" aria-label="On this page">
          <h2>On this page</h2>
          <ol>
            ${tocHtml}
          </ol>
        </aside>
      </div>

      <section class="related-section" aria-label="Related guides">
        <h2>Continue learning</h2>
        <div class="link-grid">
          ${relatedHtml}
        </div>
      </section>

      <section class="cta-panel" aria-label="Start practicing">
        <div>
          <h2>${escapeHtml(page.cta.heading)}</h2>
          <p>${escapeHtml(page.cta.description)}</p>
        </div>
        <div class="cta-actions">
          <a class="btn-primary" href="${escapeHtml(page.cta.primaryHref)}">${escapeHtml(page.cta.primaryLabel)}</a>
          <a class="btn-secondary" href="${escapeHtml(page.cta.secondaryHref)}">${escapeHtml(page.cta.secondaryLabel)}</a>
        </div>
      </section>
    </article>
  </main>
  ${renderFooter()}
  <script>${THEME_TOGGLE_SCRIPT}</script>
</body>
</html>
`;
}

function render404Page() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <script>${THEME_INIT_SCRIPT}</script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0" />
  <meta name="theme-color" content="#13a4ec" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="description" content="The requested page could not be found on Relearn.ai." />
  <title>Page Not Found | Relearn.ai</title>
  <link rel="icon" type="image/png" href="/logo.png" />
  <style>${SHARED_CSS}</style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  ${renderHeader('')}
  <main id="main-content" class="notfound-wrap">
    <div class="notfound-code" aria-hidden="true">404</div>
    <h1>Page not found</h1>
    <p class="lead">That URL does not exist on Relearn.ai. Head back home or jump into one of the public learning hubs below.</p>
    <div class="cta-actions" style="justify-content:center;margin-top:24px;">
      <a class="btn-primary" href="/">Go to homepage</a>
      <a class="btn-secondary" href="/learn/">Browse guides</a>
      <a class="btn-secondary" href="/roadmaps/">View roadmaps</a>
    </div>
  </main>
  ${renderFooter()}
  <script>${THEME_TOGGLE_SCRIPT}</script>
</body>
</html>
`;
}

function renderSitemapXml(pages) {
  const entries = [
    {
      loc: `${SITE_URL}/`,
      lastmod: LAST_MOD_HOME,
      changefreq: 'weekly',
      priority: '1.0',
    },
    ...pages.map((p) => ({
      loc: `${SITE_URL}${p.path}`,
      lastmod: p.dateModified,
      changefreq: p.changefreq,
      priority: p.sitemapPriority,
    })),
  ];

  const urlsXml = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeHtml(entry.loc)}</loc>
    <lastmod>${escapeHtml(entry.lastmod)}</lastmod>
    <changefreq>${escapeHtml(entry.changefreq)}</changefreq>
    <priority>${escapeHtml(entry.priority)}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>
`;
}

function renderHomeStaticShell() {
  return `<main data-rl-static-shell="true" style="max-width:960px;margin:0 auto;padding:48px 20px;font-family:Lexend,Inter,system-ui,sans-serif;line-height:1.6;">
    <h1>Turn what you want to learn into a plan you can follow.</h1>
    <p>Relearn.ai is an AI-powered personalized learning platform combining structured study plans, active recall flashcards, quizzes, interactive code playgrounds, and progress tracking.</p>
    <nav aria-label="Public learning hubs" style="display:flex;flex-wrap:wrap;gap:14px;margin:20px 0 28px;">
      <a href="/learn/">Learning Guides</a>
      <a href="/learn/flutter/">Flutter Guide</a>
      <a href="/learn/dart/">Dart Guide</a>
      <a href="/learn/rust/">Rust Guide</a>
      <a href="/learn/concepts/">Core Concepts</a>
      <a href="/roadmaps/">Roadmaps</a>
      <a href="/projects/">Projects</a>
      <a href="/resources/">Cheat Sheets</a>
    </nav>
    <p><a href="/#/signup">Create a free account</a> or <a href="/#/login">sign in</a> to launch your learning workspace.</p>
  </main>`;
}

async function enhanceDistIndex() {
  const indexPath = path.join(DIST_DIR, 'index.html');
  const html = await fs.readFile(indexPath, 'utf8');
  const emptyMarker = '<div id="root"></div>';
  const existingShellRe = /<div id="root"><main(?:\s+data-rl-static-shell="true")?[\s\S]*?<\/main><\/div>/;
  const replacement = `<div id="root">${renderHomeStaticShell()}</div>`;

  if (html.includes(emptyMarker)) {
    await fs.writeFile(indexPath, html.replace(emptyMarker, replacement), 'utf8');
  } else if (existingShellRe.test(html)) {
    await fs.writeFile(indexPath, html.replace(existingShellRe, replacement), 'utf8');
  } else {
    throw new Error('Could not find <div id="root"></div> marker in dist/index.html');
  }
}

async function main() {
  // Confirm dist/ exists before post-processing (never touch dist/assets/*.js!).
  await fs.access(path.join(DIST_DIR, 'index.html'));

  // 1. Inject meaningful semantic initial HTML inside dist/index.html #root
  await enhanceDistIndex();

  // 2. Generate static standalone HTML for each public SEO content page
  for (const page of SEO_CONTENT_PAGES) {
    const outPath = path.join(DIST_DIR, page.outputFile);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, renderContentPage(page), 'utf8');
  }

  // 3. Generate genuine HTTP 404 page
  await fs.writeFile(path.join(DIST_DIR, '404.html'), render404Page(), 'utf8');

  // 4. Generate sitemap.xml dynamically from the same canonical route list
  const sitemapXml = renderSitemapXml(SEO_CONTENT_PAGES);
  await fs.writeFile(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

  console.log(
    `[SEO] Enhanced dist/index.html, generated ${SEO_CONTENT_PAGES.length} static pages, dist/404.html, and dist/sitemap.xml (${SEO_CONTENT_PAGES.length + 1} URLs).`
  );
}

main().catch((err) => {
  console.error('[SEO] Static generation failed:', err);
  process.exit(1);
});
