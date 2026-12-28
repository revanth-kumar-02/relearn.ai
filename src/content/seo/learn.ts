import type { SEOContentPage } from './types';

export const learnHubPage: SEOContentPage = {
  path: '/learn/',
  outputFile: 'learn/index.html',
  title: 'Programming & Computer Science Guides | Relearn.ai',
  description:
    'Browse structured, free guides on Flutter, Dart, Rust, core programming concepts, study roadmaps, build projects, and quick reference cheat sheets.',
  eyebrow: 'Learning Guides',
  h1: 'Structured guides for building real software skills',
  lead:
    'Focused technical guides designed for active study rather than passive skimming. Pick a language or concept track, follow the code examples, and move directly into practice.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'CollectionPage',
  sitemapPriority: '0.9',
  changefreq: 'weekly',
  level: 'All levels',
  readingTime: 'Hub overview',
  highlights: [
    'Language fundamentals paired with runnable, idiomatic code examples',
    'Mental models for state, async execution, memory, and debugging',
    'Cross-linked with week-by-week roadmaps, projects, and cheat sheets',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Learn', path: '/learn/' },
  ],
  sections: [
    {
      id: 'how-to-use',
      heading: 'How to get the most out of these guides',
      paragraphs: [
        'Reading syntax explanations front to back rarely sticks. Each guide on Relearn.ai is organized around the decisions you actually make while writing code: modeling data, managing state, handling errors, and isolating bugs.',
        'Work through one section at a time. Type out or modify the code snippets yourself, predict what changes when you alter an input, and pair each guide with a concrete project milestone.',
      ],
      steps: [
        'Pick one focused track instead of splitting attention across three languages.',
        'Read the core mental model and trace the small example before building.',
        'Close the guide and write a minimal variation from memory to force active recall.',
        'Use the paired project brief to test your understanding under realistic constraints.',
      ],
    },
    {
      id: 'available-tracks',
      heading: 'Core learning tracks',
      paragraphs: [
        'Start with the track that matches what you want to ship next. Every guide connects back to shared engineering concepts so skills transfer cleanly between ecosystems.',
      ],
      table: {
        caption: 'Current Relearn.ai public learning tracks',
        headers: ['Track', 'Focus', 'Best starting point'],
        rows: [
          ['Flutter', 'Cross-platform UI, widget composition, state, and responsive layouts', 'After basic Dart syntax'],
          ['Dart', 'Null safety, collections, classes, pattern matching, and async/await', 'New to Flutter or typed OO'],
          ['Rust', 'Ownership, borrowing, enums, Result/Option, and systems fundamentals', 'Comfortable with one language'],
          ['Core Concepts', 'Active recall, data structures, complexity, async models, and debugging', 'Any stage'],
        ],
      },
    },
    {
      id: 'study-loop',
      heading: 'Turn a guide into a weekly habit',
      paragraphs: [
        'Long marathon sessions create the illusion of progress. Short, daily retrieval loops build durable fluency. Pair any guide here with a structured plan inside Relearn.ai to break topics into daily lessons, flashcards, and self-checks.',
      ],
      bullets: [
        'Day 1–2: Read the conceptual model and trace the working example line by line.',
        'Day 3–4: Reproduce the pattern in a small sandbox exercise without copying.',
        'Day 5: Write 5–8 recall prompts covering edge cases and failure modes.',
        'Day 6–7: Apply the concept inside a mini-project and note where you got stuck.',
      ],
    },
  ],
  relatedLinks: [
    {
      label: 'Flutter Development Guide',
      href: '/learn/flutter/',
      description: 'Understand the widget tree, state flow, async UI, and responsive layouts.',
      tag: 'Track',
    },
    {
      label: 'Dart Programming Guide',
      href: '/learn/dart/',
      description: 'Master sound null safety, async/await, and Dart 3 pattern matching.',
      tag: 'Track',
    },
    {
      label: 'Rust Fundamentals Guide',
      href: '/learn/rust/',
      description: 'Learn ownership, borrowing, algebraic enums, and explicit error handling.',
      tag: 'Track',
    },
    {
      label: 'Core Programming Concepts',
      href: '/learn/concepts/',
      description: 'Durable mental models for data structures, complexity, state, and debugging.',
      tag: 'Foundations',
    },
    {
      label: 'Structured Learning Roadmaps',
      href: '/roadmaps/',
      description: 'Four-week execution plans for Flutter, Rust, and full-stack web.',
      tag: 'Roadmaps',
    },
    {
      label: 'Hands-On Build Projects',
      href: '/projects/',
      description: 'Practical starter and capstone projects with clear acceptance criteria.',
      tag: 'Projects',
    },
    {
      label: 'Resources & Cheat Sheets',
      href: '/resources/',
      description: 'Quick-reference syntax tables and study checklists for daily review.',
      tag: 'Reference',
    },
  ],
  cta: {
    heading: 'Turn any topic into a personalized study plan',
    description:
      'Create a Relearn.ai account to organize lessons, practice with active recall flashcards and quizzes, and test snippets in the built-in playground.',
    primaryLabel: 'Create free account',
    primaryHref: '/#/signup',
    secondaryLabel: 'Explore roadmaps',
    secondaryHref: '/roadmaps/',
  },
};
