export type SEOSchemaType = 'WebPage' | 'TechArticle' | 'LearningResource' | 'CollectionPage';

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface CodeExample {
  language: string;
  title: string;
  code: string;
  explanation?: string;
}

export interface ContentTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface ContentSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  steps?: string[];
  codeExample?: CodeExample;
  table?: ContentTable;
  callout?: {
    label: string;
    text: string;
  };
}

export interface InternalLink {
  label: string;
  href: string;
  description: string;
  tag?: string;
}

export interface SEOFAQItem {
  question: string;
  answer: string;
}

export interface SEOContentPage {
  /** Clean trailing-slash path, e.g. "/learn/flutter/" */
  path: string;
  /** Output file relative to dist/, e.g. "learn/flutter/index.html" */
  outputFile: string;
  /** Full HTML <title> (unique per page) */
  title: string;
  /** Concise meta description (135-160 chars target) */
  description: string;
  /** Single primary H1 displayed on the page */
  h1: string;
  /** Short category eyebrow above H1 */
  eyebrow: string;
  /** Lead paragraph directly under H1 */
  lead: string;
  /** ISO date for sitemap lastmod and article schema */
  datePublished: string;
  dateModified: string;
  /** Schema.org primary entity type matching visible page content */
  schemaType: SEOSchemaType;
  /** Sitemap priority (0.0 - 1.0) and update hint */
  sitemapPriority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  /** Optional difficulty level shown visually and in LearningResource schema */
  level?: 'Beginner' | 'Intermediate' | 'All levels';
  /** Optional estimated reading/study time label */
  readingTime?: string;
  /** Key takeaways shown in a compact summary card near top */
  highlights?: string[];
  /** Breadcrumb trail from Home to current page */
  breadcrumbs: BreadcrumbItem[];
  /** Main semantic article/guide sections (each renders an <h2>) */
  sections: ContentSection[];
  /** Optional FAQ section rendered visibly */
  faqs?: SEOFAQItem[];
  /** Cross-links to related public guides/roadmaps/projects/resources */
  relatedLinks: InternalLink[];
  /** Optional primary CTA pointing into the Relearn.ai app (HashRouter) */
  cta: {
    heading: string;
    description: string;
    primaryLabel: string;
    primaryHref: string;
    secondaryLabel: string;
    secondaryHref: string;
  };
}
