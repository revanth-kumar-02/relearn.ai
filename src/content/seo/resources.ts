import type { SEOContentPage } from './types';

export const resourcesPage: SEOContentPage = {
  path: '/resources/',
  outputFile: 'resources/index.html',
  title: 'Developer Cheat Sheets & Study Resources | Relearn.ai',
  description:
    'Compact quick-reference cheat sheets for Dart & Flutter, Rust ownership, HTTP status codes, SQL essentials, and an active recall study checklist.',
  eyebrow: 'Resources',
  h1: 'Quick-reference cheat sheets for daily coding',
  lead:
    'No 200-page PDFs or fluff. Use these high-signal reference tables while practicing, debugging, or preparing for technical reviews.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'LearningResource',
  sitemapPriority: '0.8',
  changefreq: 'monthly',
  level: 'All levels',
  readingTime: '8 min read',
  highlights: [
    'Dart null-safety & Flutter layout quick fixes',
    'Rust ownership, borrowing, Option & Result combinators',
    'HTTP status codes, SQL clauses, and active recall review checklist',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Resources', path: '/resources/' },
  ],
  sections: [
    {
      id: 'dart-flutter-sheet',
      heading: 'Dart & Flutter quick reference',
      paragraphs: [
        'Keep these core idioms handy when moving between data models and widget layouts.',
      ],
      table: {
        caption: 'High-frequency Dart and Flutter patterns',
        headers: ['Pattern', 'Syntax / Widget', 'When to use'],
        rows: [
          ['Fallback if null', 'value ?? defaultVal', 'Provide safe default without using !'],
          ['Nullable property call', 'user?.name', 'Avoid throwing when object may be null'],
          ['Exhaustive switch', 'switch (state) { ... }', 'Handle every sealed subclass safely'],
          ['Responsive branching', 'LayoutBuilder(builder: ...)', 'Adapt layout to parent maxWidth'],
          ['Lazy scrolling list', 'ListView.builder(...)', 'Render long lists without upfront cost'],
        ],
      },
    },
    {
      id: 'rust-sheet',
      heading: 'Rust ownership & error handling quick reference',
      paragraphs: [
        'The most common combinators and borrowing patterns you will use daily in Rust.',
      ],
      table: {
        caption: 'Essential Rust patterns',
        headers: ['Need', 'Idiom', 'Note'],
        rows: [
          ['Propagate error', 'let v = parse(s)?;', 'Returns Err(e) early from current function'],
          ['Map success value', 'opt.map(|x| x * 2)', 'Transforms Some/Ok without unwrapping'],
          ['Convert Option to Result', 'opt.ok_or("missing")', 'Useful when ? expects a Result'],
          ['Borrow string input', 'fn f(s: &str)', 'Accepts both &str literals and &String'],
          ['Check & lint code', 'cargo clippy', 'Highlights idiomatic improvements fast'],
        ],
      },
    },
    {
      id: 'http-sql-sheet',
      heading: 'HTTP & SQL essentials',
      paragraphs: [
        'Useful status codes and query clauses for full-stack web apps and API debugging.',
      ],
      table: {
        caption: 'Key HTTP status codes and meanings',
        headers: ['Code', 'Meaning', 'Typical fix / action'],
        rows: [
          ['200 / 201', 'OK / Created', 'Request succeeded / new resource stored'],
          ['400', 'Bad Request', 'Validate payload shape, types, and required fields'],
          ['401', 'Unauthorized', 'Check auth token presence, expiry, or session'],
          ['403', 'Forbidden', 'Verify role, permissions, or RLS policy'],
          ['404', 'Not Found', 'Verify route path, ID, or missing static asset'],
          ['429', 'Too Many Requests', 'Respect rate limits and retry with backoff'],
          ['500', 'Internal Server Error', 'Inspect server logs for unhandled exceptions'],
        ],
      },
    },
    {
      id: 'recall-checklist',
      heading: '10-minute active recall session checklist',
      paragraphs: [
        'Run this quick routine at the end of every study block so new ideas survive past tomorrow.',
      ],
      steps: [
        'Close docs and summarize today’s core concept in 2–3 plain sentences.',
        'Write one tiny example from memory and test an edge case.',
        'Turn your biggest confusion or bug into 2–3 flashcard prompts.',
        'Pick one clear first task for your next study session before closing the laptop.',
      ],
    },
  ],
  relatedLinks: [
    {
      label: 'Learning Guides Hub',
      href: '/learn/',
      description: 'Read full guides behind these quick-reference tables.',
      tag: 'Hub',
    },
    {
      label: 'Core Programming Concepts',
      href: '/learn/concepts/',
      description: 'Why active recall, data structures, and debugging loops compound.',
      tag: 'Foundations',
    },
    {
      label: 'Structured Learning Roadmaps',
      href: '/roadmaps/',
      description: 'Apply these references week by week in Flutter, Rust, or Web.',
      tag: 'Roadmaps',
    },
    {
      label: 'Hands-On Build Projects',
      href: '/projects/',
      description: 'Use these cheat sheets while shipping scoped practice builds.',
      tag: 'Projects',
    },
  ],
  cta: {
    heading: 'Keep notes, flashcards, and code together',
    description:
      'Generate custom cheat sheets and export study guides inside your Relearn.ai learning workspace.',
    primaryLabel: 'Start using Relearn.ai',
    primaryHref: '/#/signup',
    secondaryLabel: 'Browse learning guides',
    secondaryHref: '/learn/',
  },
};
