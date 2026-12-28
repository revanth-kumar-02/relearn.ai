import type { SEOContentPage } from './types';

export const projectsPage: SEOContentPage = {
  path: '/projects/',
  outputFile: 'projects/index.html',
  title: 'Hands-On Programming Build Projects | Relearn.ai',
  description:
    'Practical beginner-to-intermediate software project briefs for Flutter, Rust, and Web with clear scope, acceptance criteria, and key concepts practiced.',
  eyebrow: 'Projects',
  h1: 'Scoped build projects with real acceptance criteria',
  lead:
    'Small, finished projects teach far more than half-built clones. Each brief defines a tight MVP scope and concrete checks so you know exactly when a build is done.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'LearningResource',
  sitemapPriority: '0.8',
  changefreq: 'monthly',
  level: 'All levels',
  readingTime: '10 min read',
  highlights: [
    'Small enough to finish in a weekend or single study week',
    'Clear MVP checklist so scope creep never stalls completion',
    'Covers UI state, validation, persistence, error handling, and tests',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Projects', path: '/projects/' },
  ],
  sections: [
    {
      id: 'project-flutter-flashcards',
      heading: '1. Active Recall Flashcard Deck (Flutter)',
      paragraphs: [
        'Build a lightweight mobile/web study app where learners create topic decks, add prompt-answer cards, flip to reveal, and mark whether they recalled each answer confidently.',
      ],
      bullets: [
        'Core scope: create/delete decks, add cards, study mode with card flip and progress bar.',
        'Acceptance criteria: empty state renders clearly; deleting the last card does not crash; layout works cleanly at 360px width.',
        'Concepts practiced: immutable widget composition, local state updates, form validation, widget tests.',
      ],
    },
    {
      id: 'project-rust-log-analyzer',
      heading: '2. Structured Log & Text Analyzer (Rust)',
      paragraphs: [
        'Write a fast command-line utility that reads a text or log file, counts occurrences by level (INFO, WARN, ERROR), highlights top repeating messages, and reports malformed lines cleanly.',
      ],
      bullets: [
        'Core scope: accept a file path, stream lines without loading unbounded memory, print a concise summary table.',
        'Acceptance criteria: missing file exits with a readable error (no panic); malformed lines are counted and skipped; unit tests cover parser edge cases.',
        'Concepts practiced: borrowing &str slices, HashMap aggregation, Result error propagation, cargo test.',
      ],
    },
    {
      id: 'project-web-study-timer',
      heading: '3. Keyboard-First Study Session Tracker (Web / TypeScript)',
      paragraphs: [
        'Create a distraction-free browser study timer that logs completed focus blocks to local storage, summarizes weekly minutes per topic, and stays fully usable with keyboard shortcuts.',
      ],
      bullets: [
        'Core scope: start/pause/reset timer, topic label input, daily history list, CSV export.',
        'Acceptance criteria: refreshing the page preserves history; focus states are visible on every button; works on mobile and desktop without horizontal scroll.',
        'Concepts practiced: semantic HTML, accessible state transitions, localStorage schema safety, responsive CSS.',
      ],
    },
    {
      id: 'shipping-checklist',
      heading: 'Before calling a project finished',
      paragraphs: [
        'Treat every tiny project like real software. A short polish pass turns a fragile exercise into a portfolio piece you can explain confidently in interviews.',
      ],
      steps: [
        'Test the sad paths: empty inputs, invalid strings, offline errors, narrow mobile screens.',
        'Write a concise README explaining what it does, how to run it, and one tradeoff you made.',
        'Add at least 3 automated tests covering the riskiest core logic.',
      ],
    },
  ],
  relatedLinks: [
    {
      label: 'Structured Learning Roadmaps',
      href: '/roadmaps/',
      description: 'See which week pairs best with each project brief.',
      tag: 'Roadmaps',
    },
    {
      label: 'Flutter Development Guide',
      href: '/learn/flutter/',
      description: 'Reference guide for the Active Recall Flashcard Deck project.',
      tag: 'Guide',
    },
    {
      label: 'Rust Fundamentals Guide',
      href: '/learn/rust/',
      description: 'Reference guide for the Structured Log & Text Analyzer project.',
      tag: 'Guide',
    },
    {
      label: 'Resources & Cheat Sheets',
      href: '/resources/',
      description: 'Keep syntax tables and SQL/HTTP references open while building.',
      tag: 'Reference',
    },
  ],
  cta: {
    heading: 'Plan and track your next build inside Relearn.ai',
    description:
      'Break a project into daily milestones, jot down bugs and solutions in your learning diary, and test snippets right in the playground.',
    primaryLabel: 'Create free account',
    primaryHref: '/#/signup',
    secondaryLabel: 'View learning roadmaps',
    secondaryHref: '/roadmaps/',
  },
};
