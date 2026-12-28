import type { SEOContentPage } from './types';

export const conceptsGuidePage: SEOContentPage = {
  path: '/learn/concepts/',
  outputFile: 'learn/concepts/index.html',
  title: 'Core Programming Concepts: Recall, Complexity & Debugging | Relearn.ai',
  description:
    'Strengthen the fundamentals that transfer across every programming language: active recall, data structures, Big-O tradeoffs, async mental models, and debugging.',
  eyebrow: 'Foundations',
  h1: 'Engineering concepts that transfer across languages',
  lead:
    'Frameworks change every couple of years. Mental models for choosing data structures, reasoning about latency, isolating bugs, and retaining what you study compound over your entire career.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'TechArticle',
  sitemapPriority: '0.8',
  changefreq: 'monthly',
  level: 'All levels',
  readingTime: '11 min read',
  highlights: [
    'Active recall beats re-reading notes for long-term technical retention',
    'Pick data structures by access pattern (lookup, order, uniqueness, range)',
    'Debug systematically: reproduce, narrow the boundary, inspect real state, verify',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Learn', path: '/learn/' },
    { name: 'Core Concepts', path: '/learn/concepts/' },
  ],
  sections: [
    {
      id: 'active-recall',
      heading: '1. Active recall over passive consumption',
      paragraphs: [
        'Watching a tutorial creates familiarity, not fluency. Fluency comes when your brain has to retrieve a concept or synthesize a solution without looking at the reference first.',
        'After reading any section of documentation or watching a lesson, close the tab and write down three things: what problem the feature solves, a minimal example from memory, and one edge case that breaks a naive solution.',
      ],
      bullets: [
        'Spaced repetition: revisit hard concepts after 1 day, 3 days, 7 days, and 21 days.',
        'Interleaving: mix small debugging prompts with implementation tasks in the same session.',
        'Feynman check: if you cannot explain a concept in plain sentences, identify the exact step that feels fuzzy.',
      ],
    },
    {
      id: 'data-structures',
      heading: '2. Choose data structures by access pattern',
      paragraphs: [
        'Most performance and clarity bugs start with forcing a single list/array to do every job. Ask how your code reads, checks membership, and updates records before picking a container.',
      ],
      table: {
        caption: 'Common access patterns and appropriate structures',
        headers: ['Primary operation', 'Recommended structure', 'Typical cost'],
        rows: [
          ['Ordered iteration & index access', 'Dynamic array / List / Vec', 'O(1) index, O(n) search'],
          ['Membership test & deduplication', 'HashSet / Set', 'O(1) average lookup'],
          ['Key-to-value lookup', 'HashMap / Map / dict', 'O(1) average get/set'],
          ['First-in, first-out work', 'Queue / VecDeque', 'O(1) enqueue & dequeue'],
        ],
      },
    },
    {
      id: 'async-models',
      heading: '3. Build a clean mental model for async code',
      paragraphs: [
        'Asynchronous code exists to avoid blocking execution while waiting on slow I/O—networks, disk reads, timers, or database queries. Whenever you write async/await, always trace three questions: what can fail, what happens if the request finishes after the user navigates away, and can independent awaits run concurrently?',
      ],
      bullets: [
        'Concurrent ≠ parallel: an event loop overlaps waiting on a single thread.',
        'Always attach error handling and timeouts at network boundaries.',
        'Cancel or guard stale responses so an older request never overwrites newer UI state.',
      ],
    },
    {
      id: 'debugging-loop',
      heading: '4. The four-step debugging loop',
      paragraphs: [
        'Guessing random fixes wastes hours. Treat every bug as an experiment that narrows the gap between what you assumed the program does and what it actually executes.',
      ],
      steps: [
        'Reproduce reliably with the smallest input or test case possible.',
        'Inspect the real state—inputs, HTTP responses, return values—before editing code.',
        'Cut the search space in half by checking the boundary between working and broken stages.',
        'Fix the root cause and write a brief regression test so the same bug cannot quietly return.',
      ],
    },
  ],
  relatedLinks: [
    {
      label: 'Learning Guides Hub',
      href: '/learn/',
      description: 'Jump into Flutter, Dart, or Rust tracks with runnable examples.',
      tag: 'Hub',
    },
    {
      label: 'Dart Programming Guide',
      href: '/learn/dart/',
      description: 'See null safety, async/await, and sealed state modeling in practice.',
      tag: 'Track',
    },
    {
      label: 'Rust Fundamentals Guide',
      href: '/learn/rust/',
      description: 'Deepen memory and error-handling intuition through ownership.',
      tag: 'Track',
    },
    {
      label: 'Resources & Cheat Sheets',
      href: '/resources/',
      description: 'Printable active recall checklist plus syntax quick references.',
      tag: 'Reference',
    },
  ],
  cta: {
    heading: 'Put active recall into your daily workflow',
    description:
      'Use Relearn.ai flashcards, quizzes, and structured lesson notes to turn technical reading into long-term understanding.',
    primaryLabel: 'Create free account',
    primaryHref: '/#/signup',
    secondaryLabel: 'Browse cheat sheets',
    secondaryHref: '/resources/',
  },
};
