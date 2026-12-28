import type { SEOContentPage } from './types';

export const dartGuidePage: SEOContentPage = {
  path: '/learn/dart/',
  outputFile: 'learn/dart/index.html',
  title: 'Dart Programming Guide: Null Safety, Async & Patterns | Relearn.ai',
  description:
    'Learn core Dart fundamentals for Flutter and backend tools: sound null safety, collections, sealed classes, Dart 3 pattern matching, and async/await.',
  eyebrow: 'Dart Guide',
  h1: 'Master modern Dart fundamentals',
  lead:
    'Dart powers Flutter across mobile, web, and desktop, and compiles cleanly to native code. Understanding null safety, async execution, and pattern matching removes most beginner friction before you touch a UI widget.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'TechArticle',
  sitemapPriority: '0.8',
  changefreq: 'monthly',
  level: 'Beginner',
  readingTime: '10 min read',
  highlights: [
    'Sound null safety eliminates an entire class of runtime null crashes at compile time',
    'Sealed classes + exhaustive switch expressions prevent unhandled UI states',
    'async/await works over a single-threaded event loop powered by Futures and Streams',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Learn', path: '/learn/' },
    { name: 'Dart', path: '/learn/dart/' },
  ],
  sections: [
    {
      id: 'null-safety',
      heading: '1. Sound null safety in practice',
      paragraphs: [
        'In Dart, variables cannot hold null unless their type ends with ?. This forces you to decide explicitly whether absence is valid data (for example, String? nickname) or an invariant that must always exist (String id).',
        'Avoid reaching for the bang operator (!) to silence the compiler. Instead, prefer null-aware fallbacks (??), early returns, or local variable promotion via null checks.',
      ],
      bullets: [
        'final: assigns once at runtime (ideal for most fields and locals).',
        'const: compile-time constant, deeply immutable and canonicalized.',
        'late: promises initialization before first read—use sparingly to avoid LateInitializationError.',
      ],
    },
    {
      id: 'patterns-sealed',
      heading: '2. Model state with sealed classes and switch expressions',
      paragraphs: [
        'Dart 3 introduced sealed classes and exhaustive switch expressions. Modeling loading, success, and error outcomes as separate types makes impossible combinations unrepresentable—you can never accidentally display stale data and an error banner at the same time unless you design for it.',
      ],
      codeExample: {
        language: 'dart',
        title: 'Exhaustive state modeling with sealed classes',
        code: `sealed class LoadState<T> {
  const LoadState();
}

final class Loading<T> extends LoadState<T> {
  const Loading();
}

final class Loaded<T> extends LoadState<T> {
  const Loaded(this.data);
  final T data;
}

final class Failed<T> extends LoadState<T> {
  const Failed(this.message);
  final String message;
}

String describeState<T>(LoadState<T> state) => switch (state) {
  Loading() => 'Loading...',
  Loaded(:final data) => 'Ready: $data',
  Failed(:final message) => 'Error: $message',
};

void main() {
  print(describeState(const Loading<String>()));
  print(describeState(const Loaded('3 lessons queued')));
  print(describeState(const Failed('Network unreachable')));
}`,
        explanation:
          'If you later add a new subtype such as Empty<T>, the Dart analyzer immediately flags every switch expression that needs updating.',
      },
    },
    {
      id: 'async-await',
      heading: '3. Futures, Streams, and concurrent work',
      paragraphs: [
        'A Future<T> represents a single asynchronous value or error that completes later (such as an HTTP response or file read). A Stream<T> delivers zero or more values over time (such as database listeners, timers, or user input events).',
        'When independent async operations do not rely on each other, launch them concurrently with Future.wait rather than awaiting them one by one in sequence.',
      ],
      table: {
        caption: 'Choosing the right Dart async primitive',
        headers: ['Need', 'Primitive', 'Typical usage'],
        rows: [
          ['One result later', 'Future<T>', 'API calls, reading preferences, saving a file'],
          ['Multiple values over time', 'Stream<T>', 'Real-time updates, WebSocket messages, timers'],
          ['Parallel independent tasks', 'Future.wait([...])', 'Fetching profile and settings simultaneously'],
        ],
      },
    },
    {
      id: 'collections',
      heading: '4. Expressive collections and records',
      paragraphs: [
        'Dart supports collection-if, collection-for, and the spread operator (...) directly inside list, set, and map literals. Combined with lightweight records like (int, String), you can return grouped values or build conditional UI lists without throwaway wrapper classes.',
      ],
      bullets: [
        'Use List.map/where when transforming data cleanly; convert back with .toList() when indexing.',
        'Prefer Set<String> for frequent membership checks (.contains) instead of scanning long Lists.',
        'Validate external JSON maps safely with pattern matching before constructing typed models.',
      ],
    },
  ],
  faqs: [
    {
      question: 'Is Dart similar to TypeScript or Java?',
      answer:
        'Yes. Developers coming from TypeScript, Java, C#, or Kotlin usually feel comfortable quickly. Dart pairs familiar C-style syntax with sound null safety, strong type inference, and modern pattern matching.',
    },
    {
      question: 'Can Dart be used outside Flutter?',
      answer:
        'Yes. Dart supports command-line tools, build scripts, and backend services compiled to native executables or run on the Dart VM.',
    },
  ],
  relatedLinks: [
    {
      label: 'Flutter Development Guide',
      href: '/learn/flutter/',
      description: 'Apply Dart null safety and sealed states inside responsive Flutter apps.',
      tag: 'Next step',
    },
    {
      label: 'Core Programming Concepts',
      href: '/learn/concepts/',
      description: 'Strengthen async mental models, complexity intuition, and debugging skills.',
      tag: 'Concepts',
    },
    {
      label: 'Resources & Cheat Sheets',
      href: '/resources/',
      description: 'Quick-reference Dart syntax and Flutter layout checklist.',
      tag: 'Reference',
    },
    {
      label: 'Structured Learning Roadmaps',
      href: '/roadmaps/',
      description: 'Follow the 4-week Dart-to-Flutter progression.',
      tag: 'Roadmap',
    },
  ],
  cta: {
    heading: 'Turn Dart concepts into working code',
    description:
      'Practice active recall on null safety, async patterns, and collections inside a structured Relearn.ai workspace.',
    primaryLabel: 'Create free account',
    primaryHref: '/#/signup',
    secondaryLabel: 'Continue to Flutter guide',
    secondaryHref: '/learn/flutter/',
  },
};
