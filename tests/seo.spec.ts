import { test, expect } from '@playwright/test';

const SITE_ORIGIN = 'https://relearn-ai.netlify.app';

const PUBLIC_ROUTES = [
  '/',
  '/learn/',
  '/learn/flutter/',
  '/learn/dart/',
  '/learn/rust/',
  '/learn/concepts/',
  '/roadmaps/',
  '/projects/',
  '/resources/',
];

const PRIVATE_SPA_ROUTES = [
  '/login',
  '/signup',
  '/reset-password',
  '/dashboard',
  '/progress',
  '/plan-details',
  '/learning-workspace',
  '/playground',
  '/admin',
  '/shared/demo-slug',
  '/u/demo-user',
  '/verify/demo-cert',
];

const DISALLOWED_PATTERNS = [
  /imposterz\.rev02@gmail\.com/i,
  /imposterz\.rith08@gmail\.com/i,
  /sb_secret_/i,
  /service_role/i,
  /re_[A-Za-z0-9]{20,}/,
  /BLA_BUILD_SEED/,
];

function collectSchemaTypes(node: any): string[] {
  if (!node || typeof node !== 'object') return [];
  const types: string[] = [];
  if (typeof node['@type'] === 'string') types.push(node['@type']);
  if (Array.isArray(node['@type'])) types.push(...node['@type']);
  if (Array.isArray(node['@graph'])) {
    for (const item of node['@graph']) {
      types.push(...collectSchemaTypes(item));
    }
  }
  return types;
}

test.describe('Public static HTML SEO checks (no JavaScript)', () => {
  test.use({ javaScriptEnabled: false });

  test('every public route returns 200, unique metadata, valid JSON-LD, and static content', async ({ request, page }) => {
    const seenTitles = new Set<string>();
    const seenDescriptions = new Set<string>();

    for (const route of PUBLIC_ROUTES) {
      const response = await request.get(route);
      expect(response.status(), `HTTP status for ${route}`).toBe(200);
      const html = await response.text();

      for (const pattern of DISALLOWED_PATTERNS) {
        expect(pattern.test(html), `Sensitive pattern ${pattern} leaked in ${route}`).toBe(false);
      }

      await page.goto(route, { waitUntil: 'domcontentloaded' });

      const title = await page.title();
      expect(title.length, `title non-empty on ${route}`).toBeGreaterThan(10);
      expect(seenTitles.has(title), `duplicate title "${title}" on ${route}`).toBe(false);
      seenTitles.add(title);

      const description = await page.locator('meta[name="description"]').getAttribute('content');
      expect(description?.length || 0, `description length on ${route}`).toBeGreaterThan(50);
      expect(seenDescriptions.has(description || ''), `duplicate description on ${route}`).toBe(false);
      seenDescriptions.add(description || '');

      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical, `canonical on ${route}`).toBe(`${SITE_ORIGIN}${route}`);

      const robots = await page.locator('meta[name="robots"]').getAttribute('content');
      expect(robots, `robots on ${route}`).toBe('index, follow');

      // OG & Twitter tags
      expect(await page.locator('meta[property="og:locale"]').getAttribute('content')).toBe('en_US');
      expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toBe(`${SITE_ORIGIN}/og-image.png`);
      expect(await page.locator('meta[property="og:image:width"]').getAttribute('content')).toBe('1200');
      expect(await page.locator('meta[property="og:image:height"]').getAttribute('content')).toBe('630');
      expect(await page.locator('meta[name="twitter:card"]').getAttribute('content')).toBe('summary_large_image');

      // Heading & content check (with JS disabled!)
      const h1s = page.locator('h1');
      await expect(h1s, `single H1 on ${route}`).toHaveCount(1);
      const h1Text = (await h1s.first().innerText()).trim();
      expect(h1Text.length, `H1 text on ${route}`).toBeGreaterThan(8);

      // Images must have non-empty alt text
      const imgs = await page.locator('img').all();
      for (const img of imgs) {
        const alt = await img.getAttribute('alt');
        expect(alt, `img alt missing on ${route}`).toBeTruthy();
      }

      // JSON-LD validity & no duplicate Organization / WebSite on subpages
      const jsonLdBlocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      expect(jsonLdBlocks.length, `JSON-LD count on ${route}`).toBeGreaterThan(0);

      let orgCount = 0;
      let siteCount = 0;
      let breadcrumbCount = 0;
      for (const block of jsonLdBlocks) {
        const parsed = JSON.parse(block);
        const types = collectSchemaTypes(parsed);
        orgCount += types.filter((t) => t === 'Organization').length;
        siteCount += types.filter((t) => t === 'WebSite').length;
        breadcrumbCount += types.filter((t) => t === 'BreadcrumbList').length;
      }

      if (route === '/') {
        expect(orgCount, 'home has 1 Organization').toBe(1);
        expect(siteCount, 'home has 1 WebSite').toBe(1);
      } else {
        expect(orgCount, `${route} must not duplicate Organization`).toBe(0);
        expect(siteCount, `${route} must not duplicate WebSite`).toBe(0);
        expect(breadcrumbCount, `${route} has BreadcrumbList`).toBe(1);
      }

      // Internal links must resolve cleanly
      const hrefs = await page.locator('a[href^="/"]').evaluateAll((els) =>
        els.map((el) => el.getAttribute('href') || '').filter(Boolean)
      );
      for (const rawHref of new Set(hrefs)) {
        if (rawHref.startsWith('/#/')) continue;
        const linkPath = rawHref.split('#')[0] || '/';
        const res = await request.get(linkPath);
        expect(res.status(), `broken link ${rawHref} on ${route}`).toBe(200);
      }
    }
  });

  test('nonexistent route returns genuine HTTP 404 with noindex', async ({ request, page }) => {
    const res = await request.get('/nonexistent-seo-check');
    expect(res.status()).toBe(404);
    expect(res.headers()['x-robots-tag']).toContain('noindex');

    await page.goto('/nonexistent-seo-check', { waitUntil: 'domcontentloaded' });
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
    await expect(page.locator('h1')).toContainText('Page not found');
  });

  test('private/auth routes send X-Robots-Tag noindex, nofollow', async ({ request }) => {
    for (const route of PRIVATE_SPA_ROUTES) {
      const res = await request.get(route);
      expect(res.status(), `status for ${route}`).toBe(200);
      expect(res.headers()['x-robots-tag'], `X-Robots-Tag on ${route}`).toBe('noindex, nofollow');
    }
  });

  test('missing hashed asset returns genuine 404', async ({ request }) => {
    const res = await request.get('/assets/does-not-exist-12345.js');
    expect(res.status()).toBe(404);
  });

  test('sitemap.xml contains only canonical public URLs and all resolve 200', async ({ request }) => {
    const res = await request.get('/sitemap.xml');
    expect(res.status()).toBe(200);
    const xml = await res.text();
    const locs = Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g)).map((m) => m[1]);

    expect(locs.length).toBe(PUBLIC_ROUTES.length);
    for (const route of PUBLIC_ROUTES) {
      expect(locs).toContain(`${SITE_ORIGIN}${route}`);
    }
    for (const loc of locs) {
      expect(loc.startsWith('https://')).toBe(true);
      expect(loc.includes('#')).toBe(false);
      expect(loc.includes('/login')).toBe(false);
      expect(loc.includes('/dashboard')).toBe(false);
      expect(loc.includes('/admin')).toBe(false);
      const localPath = loc.replace(SITE_ORIGIN, '') || '/';
      const check = await request.get(localPath);
      expect(check.status(), `sitemap URL ${loc}`).toBe(200);
    }
  });

  test('robots.txt allows public hubs, leaves login/signup readable, and references sitemap', async ({ request }) => {
    const res = await request.get('/robots.txt');
    expect(res.status()).toBe(200);
    const txt = await res.text();
    expect(txt).toContain('Allow: /learn/');
    expect(txt).toContain('Allow: /roadmaps/');
    expect(txt).toContain('Allow: /projects/');
    expect(txt).toContain('Allow: /resources/');
    expect(txt).not.toMatch(/^Disallow:\s*\/login\s*$/m);
    expect(txt).not.toMatch(/^Disallow:\s*\/signup\s*$/m);
    expect(txt).toContain('Disallow: /dashboard');
    expect(txt).toContain('Disallow: /admin');
    expect(txt).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });
});

test.describe('Responsive mobile layout & React SPA mount checks', () => {
  test('static guide pages have zero horizontal overflow on 390x844 mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/learn/', '/learn/flutter/', '/learn/rust/', '/roadmaps/', '/resources/']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `horizontal overflow on mobile ${route}`).toBe(false);
    }
  });

  test('React app mounts cleanly on / with single H1 and no duplicate Organization JSON-LD', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toContainText('Turn what you want to learn');

    // Verify footer links to public SEO hubs are rendered after hydration
    await expect(page.locator('footer a[href="/learn/"]')).toBeVisible();
    await expect(page.locator('footer a[href="/roadmaps/"]')).toBeVisible();
    await expect(page.locator('footer a[href="/projects/"]')).toBeVisible();
    await expect(page.locator('footer a[href="/resources/"]')).toBeVisible();

    const jsonLdBlocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    let orgCount = 0;
    for (const block of jsonLdBlocks) {
      orgCount += collectSchemaTypes(JSON.parse(block)).filter((t) => t === 'Organization').length;
    }
    expect(orgCount).toBe(1);
    expect(pageErrors, 'runtime pageerrors on /').toEqual([]);
  });

  test('HashRouter login route sets noindex and loads cleanly', async ({ page }) => {
    await page.goto('/#/login', { waitUntil: 'networkidle' });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
  });
});
