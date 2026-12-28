import type { SEOContentPage } from './types';

export const rustGuidePage: SEOContentPage = {
  path: '/learn/rust/',
  outputFile: 'learn/rust/index.html',
  title: 'Rust Fundamentals Guide: Ownership, Borrowing & Errors | Relearn.ai',
  description:
    'Learn Rust fundamentals with clear mental models: ownership, borrowing, references, Option and Result error handling, structs, enums, and idiomatic code.',
  eyebrow: 'Rust Guide',
  h1: 'Learn Rust ownership without fighting the compiler',
  lead:
    'Rust achieves memory safety and fearless concurrency without a garbage collector. Once you internalize three ownership rules and how Result/Option replace null and exceptions, compiler messages shift from roadblocks to helpful design feedback.',
  datePublished: '2026-12-28',
  dateModified: '2026-12-28',
  schemaType: 'TechArticle',
  sitemapPriority: '0.9',
  changefreq: 'monthly',
  level: 'Intermediate',
  readingTime: '14 min read',
  highlights: [
    'Every value has a single owner and is dropped automatically when that owner leaves scope',
    'Borrow freely with shared references (&T) or exclusively with one mutable reference (&mut T)',
    'Handle absence and failure explicitly via Option<T>, Result<T, E>, and the ? operator',
  ],
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Learn', path: '/learn/' },
    { name: 'Rust', path: '/learn/rust/' },
  ],
  sections: [
    {
      id: 'ownership-rules',
      heading: '1. The three rules of ownership',
      paragraphs: [
        'Instead of tracing allocations at runtime or asking you to call free() manually, Rust enforces memory lifetime rules at compile time. For heap-allocated values like String or Vec<T>, assignment moves ownership rather than silently aliasing the same buffer.',
      ],
      bullets: [
        'Each value in Rust has exactly one owner.',
        'When the owner goes out of scope, the value is automatically dropped and freed.',
        'Simple fixed-size stack types (integers, booleans, floats) implement Copy and duplicate cheaply.',
      ],
    },
    {
      id: 'borrowing',
      heading: '2. Borrow instead of cloning everywhere',
      paragraphs: [
        'Beginners often silence borrow-checker errors by calling .clone() everywhere. When a function only needs to read data, accept a shared reference (&str, &[T]). When it needs to update data in place, accept a mutable reference (&mut T).',
        'At any point in a scope, Rust permits either any number of immutable references OR exactly one mutable reference. That single invariant prevents iterator invalidation and data races at compile time.',
      ],
      table: {
        caption: 'Parameter passing guide for idiomatic Rust',
        headers: ['Function need', 'Parameter type', 'Caller effect'],
        rows: [
          ['Read only', '&str, &[T], or &MyStruct', 'Caller keeps ownership'],
          ['Modify in place', '&mut String or &mut MyStruct', 'Caller keeps ownership after borrow ends'],
          ['Consume / store forever', 'String or MyStruct', 'Ownership moves into the function'],
        ],
      },
    },
    {
      id: 'error-handling',
      heading: '3. Explicit errors with Option and Result',
      paragraphs: [
        'Rust has no null value and no unchecked exceptions. Functions that might return nothing return Option<T>. Functions that might fail return Result<T, E>. Matching both variants—or propagating errors cleanly with ?—ensures failure paths are visible right in the function signature.',
      ],
      codeExample: {
        language: 'rust',
        title: 'Parsing and summarizing scores safely',
        code: `use std::num::ParseIntError;

fn parse_valid_score(raw: &str) -> Result<u32, String> {
    let value: u32 = raw
        .trim()
        .parse()
        .map_err(|e: ParseIntError| format!("invalid number '{raw}': {e}"))?;

    if value > 100 {
        return Err(format!("score {value} exceeds 100"));
    }
    Ok(value)
}

fn average(scores: &[u32]) -> Option<f64> {
    if scores.is_empty() {
        return None;
    }
    let sum: u32 = scores.iter().sum();
    Some(sum as f64 / scores.len() as f64)
}

fn main() {
    let inputs = ["88", "94", "76"];
    let mut parsed = Vec::new();

    for raw in inputs {
        match parse_valid_score(raw) {
            Ok(score) => parsed.push(score),
            Err(err) => eprintln!("Skipping input: {err}"),
        }
    }

    match average(&parsed) {
        Some(avg) => println!("Average score: {avg:.1}"),
        None => println!("No valid scores provided."),
    }
}`,
        explanation:
          'Notice how parse_valid_score borrows &str without allocating a new String, returns explicit errors with Result, and average prevents division by zero with Option.',
      },
    },
    {
      id: 'tooling',
      heading: '4. Lean on Cargo, Clippy, and compiler diagnostics',
      paragraphs: [
        'Rust ships with a unified toolchain. Run cargo test while iterating, cargo fmt for consistent formatting, and cargo clippy to catch unidiomatic patterns early. Read compiler errors from top to bottom—Rust frequently prints the exact borrowing conflict and suggests the minimal change.',
      ],
      bullets: [
        'cargo check: fast type-checking without emitting a final binary.',
        'cargo test: runs unit and integration tests colocated with your modules.',
        'cargo clippy: suggests idiomatic iterator, match, and borrowing improvements.',
      ],
    },
  ],
  faqs: [
    {
      question: 'Is Rust a good first programming language?',
      answer:
        'You can learn Rust first, though most learners progress faster after gaining comfort with loops, functions, and basic data structures in a gentler language like Python or JavaScript. Rust rewards knowing what problem ownership solves.',
    },
    {
      question: 'When should I use unwrap()?',
      answer:
        'Reserve unwrap() and expect() for quick prototypes, tests, or invariants guaranteed by construction. In user-facing code, return Result/Option and handle failure explicitly.',
    },
  ],
  relatedLinks: [
    {
      label: '4-Week Rust Systems Roadmap',
      href: '/roadmaps/',
      description: 'From cargo new and ownership to building a reliable CLI tool.',
      tag: 'Roadmap',
    },
    {
      label: 'Hands-On Build Projects',
      href: '/projects/',
      description: 'Scoped Rust CLI and parser projects to cement borrowing habits.',
      tag: 'Projects',
    },
    {
      label: 'Rust Ownership Quick Reference',
      href: '/resources/',
      description: 'Compact table of borrowing, slices, Option, and Result combinators.',
      tag: 'Reference',
    },
    {
      label: 'Core Programming Concepts',
      href: '/learn/concepts/',
      description: 'Memory, data structures, complexity, and systematic debugging.',
      tag: 'Concepts',
    },
  ],
  cta: {
    heading: 'Build fluency with a structured Rust path',
    description:
      'Break ownership, traits, lifetimes, and async Rust into daily bite-sized lessons with flashcards and an integrated code playground.',
    primaryLabel: 'Start learning Rust',
    primaryHref: '/#/signup',
    secondaryLabel: 'See Rust projects',
    secondaryHref: '/projects/',
  },
};
