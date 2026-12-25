import {
  classifyLunaIntent,
  type HistorySummaryInput,
} from '../lunaIntentRouter';
import { buildLunaSystemPrompt } from '../lunaPolicy';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    console.log(`  ✓ ${msg}`);
    passed++;
  } else {
    console.error(`  ✗ ${msg}`);
    failed++;
  }
}

function hasAll(actual: readonly string[], expected: readonly string[]): boolean {
  return expected.every((item) => actual.includes(item));
}

console.log('=== Running Luna Intent Classification & Behaviour Routing Tests ===\n');

const calculatorHistory: HistorySummaryInput[] = [
  { role: 'user', content: 'Build a calculator' },
  {
    role: 'assistant',
    content:
      "Here's a basic calculator:\n\n```python\na = float(input('First: '))\nb = float(input('Second: '))\nwhile True:\n    op = input('Op: ')\n    if op == '+':\n        print(a + b)\n        break\n```",
  },
];

// 1. All 12 regression table scenarios
const cases: Array<{
  name: string;
  message: string;
  history?: readonly HistorySummaryInput[];
  expectedBehaviours: readonly string[];
  expectContext?: boolean;
  expectValidateCode: boolean;
}> = [
  {
    name: 'Hi Luna',
    message: 'Hi Luna',
    expectedBehaviours: ['conversation'],
    expectValidateCode: false,
  },
  {
    name: 'Give me Python code',
    message: 'Give me Python code',
    expectedBehaviours: ['coding'],
    expectValidateCode: true,
  },
  {
    name: 'Build a calculator',
    message: 'Build a calculator',
    expectedBehaviours: ['coding'],
    expectValidateCode: true,
  },
  {
    name: 'Fix this Python error',
    message: 'Fix this Python error',
    expectedBehaviours: ['coding', 'reasoning'],
    expectValidateCode: true,
  },
  {
    name: 'Explain recursion',
    message: 'Explain recursion',
    expectedBehaviours: ['learning'],
    expectValidateCode: true,
  },
  {
    name: 'Why does this algorithm work?',
    message: 'Why does this algorithm work?',
    expectedBehaviours: ['reasoning'],
    expectValidateCode: true,
  },
  {
    name: 'Write project documentation',
    message: 'Write project documentation',
    expectedBehaviours: ['writing'],
    expectValidateCode: false,
  },
  {
    name: 'Create a 30-day study plan',
    message: 'Create a 30-day study plan',
    expectedBehaviours: ['planning'],
    expectValidateCode: false,
  },
  {
    name: 'Add multiplication to that calculator',
    message: 'Add multiplication to that calculator',
    history: calculatorHistory,
    expectedBehaviours: ['coding'],
    expectContext: true,
    expectValidateCode: true,
  },
  {
    name: 'Explain how that loop works',
    message: 'Explain how that loop works',
    history: calculatorHistory,
    expectedBehaviours: ['learning'],
    expectContext: true,
    expectValidateCode: true,
  },
  {
    name: 'Convert it into Java',
    message: 'Convert it into Java',
    history: calculatorHistory,
    expectedBehaviours: ['coding'],
    expectContext: true,
    expectValidateCode: true,
  },
  {
    name: 'Thanks Luna',
    message: 'Thanks Luna',
    history: calculatorHistory,
    expectedBehaviours: ['conversation'],
    expectValidateCode: false,
  },
  {
    name: 'Create a number guessing game',
    message: 'Create a number guessing game.',
    expectedBehaviours: ['coding'],
    expectValidateCode: true,
  },
  {
    name: 'Make the calculator repeat until the user exits',
    message: 'Make the calculator repeat until the user exits.',
    history: calculatorHistory,
    expectedBehaviours: ['coding'],
    expectContext: true,
    expectValidateCode: true,
  },
  {
    name: 'Build a simple tic tac toe game',
    message: 'Build a simple tic tac toe game',
    expectedBehaviours: ['coding'],
    expectValidateCode: true,
  },
  {
    name: 'Write a quick binary search function',
    message: 'Write a quick binary search function',
    expectedBehaviours: ['coding'],
    expectValidateCode: true,
  },
  {
    name: 'Make the game restart automatically',
    message: 'Make the game restart automatically',
    history: calculatorHistory,
    expectedBehaviours: ['coding'],
    expectContext: true,
    expectValidateCode: true,
  },
];

for (const c of cases) {
  const res = classifyLunaIntent(c.message, c.history);
  assert(
    hasAll(res.behaviours, c.expectedBehaviours),
    `"${c.name}" → behaviours [${res.behaviours.join(', ')}] includes [${c.expectedBehaviours.join(', ')}]`
  );
  if (c.expectContext !== undefined) {
    assert(
      res.referencesPreviousCode === c.expectContext,
      `"${c.name}" → referencesPreviousCode=${res.referencesPreviousCode}`
    );
  }
  assert(
    res.shouldValidateCode === c.expectValidateCode,
    `"${c.name}" → shouldValidateCode=${res.shouldValidateCode}`
  );
}

// 2. Ambiguous follow-ups
const whyFollowUp = classifyLunaIntent('Why?', calculatorHistory);
assert(
  whyFollowUp.isFollowUp && whyFollowUp.behaviours.includes('reasoning'),
  'Ambiguous "Why?" follow-up routes to reasoning'
);

const shorterFollowUp = classifyLunaIntent('Make it shorter', calculatorHistory);
assert(
  shorterFollowUp.isFollowUp &&
    shorterFollowUp.referencesPreviousCode &&
    shorterFollowUp.behaviours.includes('coding'),
  '"Make it shorter" after code routes to coding with code context'
);

// 3. Multi-turn switching inside a single conversation
const turn1 = classifyLunaIntent('Give me a Python calculator', []);
const turn2 = classifyLunaIntent('Explain how the loop works', calculatorHistory);
const turn3 = classifyLunaIntent('Convert it into Java', [
  ...calculatorHistory,
  { role: 'user', content: 'Explain how the loop works' },
  { role: 'assistant', content: 'The while loop repeats until a valid operator is entered.' },
]);
assert(
  turn1.behaviours.includes('coding') &&
    turn2.behaviours.includes('learning') &&
    !turn2.behaviours.includes('coding') &&
    turn3.behaviours.includes('coding') &&
    turn3.referencesPreviousCode,
  'Switches coding -> learning -> coding cleanly while retaining code context'
);

// 4. Complexity inference
assert(
  classifyLunaIntent('Build a simple Python calculator').complexity === 'beginner',
  'Simple request infers beginner complexity'
);
assert(
  classifyLunaIntent('Build a production-ready scalable API').complexity === 'advanced',
  'Production-ready request infers advanced complexity'
);

// 5. Prompt composition checks
const greetingClass = classifyLunaIntent('Hi Luna');
const greetingPrompt = buildLunaSystemPrompt('English', undefined, {
  classification: greetingClass,
});
assert(
  greetingPrompt.includes("You are Luna, Relearn.ai's learning companion.") &&
    greetingPrompt.includes('Conversational focus:') &&
    !greetingPrompt.includes('Style examples ('),
  'Conversation prompt keeps Luna identity and omits coding style examples'
);

const codingClass = classifyLunaIntent('Give me Python code');
const codingPrompt = buildLunaSystemPrompt('English', undefined, {
  classification: codingClass,
});
assert(
  codingPrompt.includes("You are Luna, Relearn.ai's learning companion.") &&
    codingPrompt.includes('Programming focus:') &&
    codingPrompt.includes('Style examples ('),
  'Coding prompt includes Programming focus and coding style examples'
);

const contextExplainPrompt = buildLunaSystemPrompt('English', undefined, {
  classification: turn2,
});
assert(
  contextExplainPrompt.includes('Teaching focus:') &&
    contextExplainPrompt.includes('Context note:'),
  'Contextual explanation prompt includes Teaching focus and Context note'
);

const attachedCodeClass = classifyLunaIntent('Review this', [], true);
assert(
  attachedCodeClass.behaviours.includes('coding'),
  'Code attachment with terse prompt routes to coding'
);

console.log(`\n=== Test Summary: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
