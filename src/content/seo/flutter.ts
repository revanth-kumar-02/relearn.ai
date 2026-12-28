import type { SEOContentPage } from './types';

export const flutterGuidePage: SEOContentPage = {
  path: '/learn/flutter/',
  outputFile: 'learn/flutter/index.html',
  title: 'Flutter Development Guide: Widgets, State & Layouts | Relearn.ai',
  description:
    'A practical guide to Flutter development covering widget composition, immutable UI trees, local state, async data loading, responsive layouts, and testing.',
  eyebrow: 'Flutter Guide',
  h1: 'Build clean, responsive apps with Flutter',
  lead:
    'Learn how Flutter renders UI from an immutable tree of widgets, how to keep state predictable, and how to structure layouts that adapt cleanly across phones, tablets, and desktop screens.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'TechArticle',
  sitemapPriority: '0.9',
  changefreq: 'monthly',
  level: 'Beginner',
  readingTime: '12 min read',
  highlights: [
    'Think of UI as a pure function of state: UI = f(state)',
    'Prefer small, focused StatelessWidgets over deep build methods',
    'Use LayoutBuilder and Expanded/Flexible instead of hardcoded pixel widths',
    'Handle loading, error, and empty states explicitly for async screens',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Learn', path: '/learn/' },
    { name: 'Flutter', path: '/learn/flutter/' },
  ],
  sections: [
    {
      id: 'widget-tree',
      heading: '1. Understand the widget tree and composition',
      paragraphs: [
        'In Flutter, almost everything visible—layout, padding, typography, gestures, and screens—is a widget. Widgets are lightweight, immutable configuration objects. When data changes, Flutter rebuilds the affected subtree and reconciles only the underlying render objects that changed.',
        'Instead of subclassing heavy UI views and mutating them directly, compose small single-purpose widgets. Extracting a widget class also lets Flutter short-circuit rebuilds with const constructors and makes widget tests far easier to write.',
      ],
      bullets: [
        'StatelessWidget: output depends only on constructor arguments and InheritedWidgets (like Theme).',
        'StatefulWidget: holds mutable UI state inside a paired State object that survives rebuilds.',
        'const constructors: allow Dart to canonicalize unchanged widget instances across frames.',
      ],
    },
    {
      id: 'state-example',
      heading: '2. Manage local state cleanly',
      paragraphs: [
        'Keep state as close as possible to the widgets that read or update it. For a self-contained screen interaction such as a filter toggle or counter, StatefulWidget with setState is clear and fast. Reach for ValueNotifier, ChangeNotifier, or an app-level store only when multiple distant branches share the same state.',
      ],
      codeExample: {
        language: 'dart',
        title: 'Minimal stateful study timer card',
        code: `import 'package:flutter/material.dart';

class StudyCheckCard extends StatefulWidget {
  const StudyCheckCard({super.key, required this.topic});

  final String topic;

  @override
  State<StudyCheckCard> createState() => _StudyCheckCardState();
}

class _StudyCheckCardState extends State<StudyCheckCard> {
  int _completedReps = 0;

  void _recordRep() {
    setState(() => _completedReps += 1);
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(widget.topic, style: textTheme.titleMedium),
                  const SizedBox(height: 4),
                  Text('Recall reps completed: $_completedReps'),
                ],
              ),
            ),
            FilledButton(
              onPressed: _recordRep,
              child: const Text('Log rep'),
            ),
          ],
        ),
      ),
    );
  }
}`,
        explanation:
          'Expanded prevents text overflow on narrow viewports while setState triggers a scoped rebuild of only this card.',
      },
    },
    {
      id: 'layouts',
      heading: '3. Avoid overflows with constraint-based layouts',
      paragraphs: [
        'Flutter layout follows one core rule: constraints go down, sizes go up, and the parent sets the position. Most RenderFlex overflow errors happen when an unbounded child (like a ListView) sits directly inside a Column, or when a Row child cannot shrink below its natural text width.',
      ],
      table: {
        caption: 'Common Flutter layout issues and idiomatic fixes',
        headers: ['Symptom', 'Typical cause', 'Idiomatic fix'],
        rows: [
          ['Right/bottom yellow-black stripe', 'Row or Column exceeds parent bounds', 'Wrap flexible child in Expanded/Flexible or enable scrolling'],
          ['Vertical viewport unbounded height', 'ListView inside a Column with no height constraint', 'Wrap ListView in Expanded or give the container a finite height'],
          ['Cramped tablet/desktop UI', 'Single column stretched across wide screens', 'Switch layout with LayoutBuilder and cap content maxWidth'],
        ],
      },
    },
    {
      id: 'async-data',
      heading: '4. Design async screens with explicit states',
      paragraphs: [
        'When loading remote data or local storage, never create the Future directly inside build()—every parent rebuild would re-trigger the request. Store the Future in initState() (or manage state in a controller) and always render distinct loading, empty, error, and data views.',
      ],
      bullets: [
        'Cache futures outside build() so UI animations or theme changes do not repeat network calls.',
        'Use ListView.builder for long lists so only visible items are instantiated.',
        'Guard BuildContext usage after await with if (!mounted) return; to avoid lifecycle exceptions.',
      ],
    },
    {
      id: 'testing-next-steps',
      heading: '5. Verify early with widget tests',
      paragraphs: [
        'Flutter ships with a fast headless test runner. Before adding complex navigation or backend integrations, write a widget test that pumps your screen, taps primary controls, and asserts visible output. Pair this guide with our Dart fundamentals reference to sharpen null safety and async fluency.',
      ],
      callout: {
        label: 'Recommended next step',
        text: 'Follow the 4-Week Flutter Roadmap to turn these widget fundamentals into a tested multi-screen app.',
      },
    },
  ],
  faqs: [
    {
      question: 'Should I learn Dart before starting Flutter?',
      answer:
        'Spend a few days on Dart basics—types, sound null safety, classes, lists/maps, and async/await—before building multi-screen Flutter apps. You do not need to master every advanced language feature upfront.',
    },
    {
      question: 'Which state management solution should beginners use first?',
      answer:
        'Start with StatefulWidget, setState, and ValueNotifier/ChangeNotifier built into Flutter. Once you understand lifting state up and avoiding unnecessary rebuilds, adopting Riverpod, Provider, or Bloc becomes much clearer.',
    },
  ],
  relatedLinks: [
    {
      label: 'Dart Programming Guide',
      href: '/learn/dart/',
      description: 'Null safety, async/await, and pattern matching behind every Flutter app.',
      tag: 'Prerequisite',
    },
    {
      label: '4-Week Flutter Roadmap',
      href: '/roadmaps/',
      description: 'Step-by-step schedule from layout basics to shipping a real app.',
      tag: 'Roadmap',
    },
    {
      label: 'Hands-On Build Projects',
      href: '/projects/',
      description: 'Build a scoped study flashcard app or expense tracker with clear goals.',
      tag: 'Project',
    },
    {
      label: 'Flutter & Dart Cheat Sheet',
      href: '/resources/',
      description: 'Compact widget, constraint, and async quick reference.',
      tag: 'Reference',
    },
  ],
  cta: {
    heading: 'Practice Flutter with a custom daily plan',
    description:
      'Generate a structured Flutter learning plan tailored to your current level, keep notes alongside code, and review key widget concepts with active recall.',
    primaryLabel: 'Start learning on Relearn.ai',
    primaryHref: '/#/signup',
    secondaryLabel: 'Read the Dart guide',
    secondaryHref: '/learn/dart/',
  },
};
