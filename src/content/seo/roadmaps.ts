import type { SEOContentPage } from './types';

export const roadmapsPage: SEOContentPage = {
  path: '/roadmaps/',
  outputFile: 'roadmaps/index.html',
  title: 'Structured Programming Learning Roadmaps | Relearn.ai',
  description:
    'Follow focused 4-week study roadmaps for Flutter mobile apps, Rust systems programming, and full-stack web foundations with clear weekly deliverables.',
  eyebrow: 'Roadmaps',
  h1: 'Four-week roadmaps with concrete weekly milestones',
  lead:
    'Each roadmap focuses on one clear outcome instead of an overwhelming checklist of 50 technologies. Finish a week only after shipping its small deliverable.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'LearningResource',
  sitemapPriority: '0.9',
  changefreq: 'weekly',
  level: 'All levels',
  readingTime: '9 min read',
  highlights: [
    'Scoped to ~45–60 minutes of focused practice per day',
    'Every week ends with a tangible artifact you can run and review',
    'Directly links to guides, starter projects, and quick-reference sheets',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Roadmaps', path: '/roadmaps/' },
  ],
  sections: [
    {
      id: 'flutter-roadmap',
      heading: 'Track A — 4-Week Flutter & Dart Roadmap',
      paragraphs: [
        'Designed for learners who want to build clean, responsive mobile and web UIs without drowning in state-management debates early on.',
      ],
      table: {
        caption: 'Flutter & Dart weekly plan',
        headers: ['Week', 'Core focus', 'End-of-week deliverable'],
        rows: [
          ['Week 1', 'Dart null safety, collections, classes, async/await', 'Console habit log parser with typed models'],
          ['Week 2', 'Widget tree, Row/Column, Expanded, responsive LayoutBuilder', 'Static responsive profile & task card layout'],
          ['Week 3', 'StatefulWidget, lifting state, navigation, form validation', 'Interactive flashcard deck with add/flip/delete'],
          ['Week 4', 'HTTP/JSON parsing, loading/error states, widget tests', 'Tested mini app fetching public JSON data'],
        ],
      },
      callout: {
        label: 'Study pairing',
        text: 'Read the Dart Guide in Week 1 and the Flutter Development Guide in Weeks 2–4.',
      },
    },
    {
      id: 'rust-roadmap',
      heading: 'Track B — 4-Week Rust Systems Roadmap',
      paragraphs: [
        'Built for developers who already know one language and want solid ownership, borrowing, and explicit error-handling habits.',
      ],
      table: {
        caption: 'Rust fundamentals weekly plan',
        headers: ['Week', 'Core focus', 'End-of-week deliverable'],
        rows: [
          ['Week 1', 'Cargo workflow, expressions, structs, enums, match', 'Temperature & unit converter binary'],
          ['Week 2', 'Ownership, borrowing, slices, String vs &str', 'Word & line statistics analyzer with zero unnecessary clones'],
          ['Week 3', 'Option, Result, ? operator, custom errors, unit tests', 'Strict CSV score validator with helpful error messages'],
          ['Week 4', 'Traits, generics, iterators, file I/O CLI basics', 'Small search/filter CLI tool tested with cargo test'],
        ],
      },
    },
    {
      id: 'web-roadmap',
      heading: 'Track C — 4-Week Full-Stack Web Foundations',
      paragraphs: [
        'A focused path for building accessible, database-backed web apps with modern HTML, CSS, TypeScript, and SQL.',
      ],
      table: {
        caption: 'Web foundations weekly plan',
        headers: ['Week', 'Core focus', 'End-of-week deliverable'],
        rows: [
          ['Week 1', 'Semantic HTML, accessible forms, responsive CSS Grid/Flex', 'Responsive study dashboard layout'],
          ['Week 2', 'TypeScript basics, DOM events, fetch, loading/error UX', 'Interactive API search UI with keyboard support'],
          ['Week 3', 'Relational SQL modeling, constraints, indexing, REST basics', 'Normalized schema + CRUD endpoint design'],
          ['Week 4', 'Auth boundaries, validation, deployment checks, testing', 'Deployed small tracker with end-to-end smoke tests'],
        ],
      },
    },
    {
      id: 'adapting-pace',
      heading: 'How to adapt a roadmap to your schedule',
      paragraphs: [
        'Missing a day should never derail a month of momentum. Measure progress by shipped deliverables rather than streak guilt. If a concept feels shaky after Week 2, spend two extra days building a second tiny variation before moving forward.',
      ],
      bullets: [
        'Limit active study tracks to one primary language at a time.',
        'Keep a short learning diary of bugs solved and concepts that finally clicked.',
        'Review prior weeks’ flashcards for 10 minutes before starting a new milestone.',
      ],
    },
  ],
  relatedLinks: [
    {
      label: 'Flutter Development Guide',
      href: '/learn/flutter/',
      description: 'Companion guide for Weeks 2–4 of the Flutter roadmap.',
      tag: 'Guide',
    },
    {
      label: 'Dart Programming Guide',
      href: '/learn/dart/',
      description: 'Companion guide for Week 1 of the Flutter roadmap.',
      tag: 'Guide',
    },
    {
      label: 'Rust Fundamentals Guide',
      href: '/learn/rust/',
      description: 'Companion guide for the 4-week Rust roadmap.',
      tag: 'Guide',
    },
    {
      label: 'Hands-On Build Projects',
      href: '/projects/',
      description: 'Detailed project briefs with acceptance criteria for each milestone.',
      tag: 'Projects',
    },
  ],
  cta: {
    heading: 'Generate your own tailored roadmap',
    description:
      'Tell Relearn.ai your goal, current skill level, and daily time budget to get a structured plan with notes, quizzes, and progress tracking.',
    primaryLabel: 'Build my learning plan',
    primaryHref: '/#/signup',
    secondaryLabel: 'Browse project briefs',
    secondaryHref: '/projects/',
  },
};
