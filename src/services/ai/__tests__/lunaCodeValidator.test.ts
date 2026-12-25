import {
  extractCodeBlocks,
  isDefinitionOnlyRequest,
  validateLunaResponse,
  buildValidationRetryPrompt,
} from '../lunaCodeValidator';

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

console.log('=== Running Luna Code Validator Tests ===\n');

// 1. Plain conversational text passes
const conv = validateLunaResponse('Explain what Python is', 'Python is a high-level language.');
assert(conv.valid && conv.blockCount === 0, 'Plain conversational response passes');

// 2. Unclosed fence detected
const unclosed = validateLunaResponse('Give me Python code', '```python\nx = 1\nprint(x)');
assert(
  !unclosed.valid && unclosed.issues[0].code === 'unclosed_fence',
  'Detects unclosed code fence'
);

// 3. Empty code block detected
const emptyBlock = validateLunaResponse('Give me Python code', '```python\n   \n```');
assert(
  !emptyBlock.valid && emptyBlock.issues[0].code === 'empty_code_block',
  'Detects empty code block'
);

// 4. Valid flat Python program passes
const validFlat = validateLunaResponse(
  'Give me a Python calculator',
  '```python\na = float(input("A: "))\nb = float(input("B: "))\nprint(a + b)\n```'
);
assert(validFlat.valid, 'Valid flat Python program passes');

// 5. Function-only request with valid def passes (NOT flagged incomplete!)
assert(isDefinitionOnlyRequest('Write a function to calculate factorial'), 'Detects function-only intent');
const validFunc = validateLunaResponse(
  'Write a function to calculate factorial',
  '```python\ndef factorial(n):\n    result = 1\n    for i in range(2, n + 1):\n        result *= i\n    return result\n```'
);
assert(validFunc.valid, 'Valid standalone function passes when user asked for a function');

// 6. Program request with ONLY uncalled function definition flagged incomplete
assert(!isDefinitionOnlyRequest('Give me a Python calculator'), 'Program request is not definition-only');
const stubProgram = validateLunaResponse(
  'Give me a Python calculator',
  '```python\ndef calculate(a, b):\n    return a + b\n```'
);
assert(
  !stubProgram.valid && stubProgram.issues.some((i) => i.code === 'incomplete_program'),
  'Flags function-only response as incomplete_program when user asked for a program'
);

// 7. Placeholder / pass-only function body detected
const passOnly = validateLunaResponse(
  'Write a function to calculate factorial',
  '```python\ndef factorial(n):\n    """Compute n!"""\n    pass\n```'
);
assert(
  !passOnly.valid && passOnly.issues.some((i) => i.code === 'placeholder_only'),
  'Detects docstring + pass placeholder-only function'
);

// 8. Python syntax error: missing colon
const missingColon = validateLunaResponse(
  'Write a function to add',
  '```python\ndef add(a, b)\n    return a + b\n```'
);
assert(
  !missingColon.valid && missingColon.issues[0].code === 'syntax_error',
  'Detects missing colon on Python def header'
);

// 9. Python syntax error: unmatched parenthesis
const unmatchedParen = validateLunaResponse(
  'Give me Python code',
  '```python\nprint("hello"\n```'
);
assert(
  !unmatchedParen.valid && unmatchedParen.issues[0].code === 'syntax_error',
  'Detects unmatched parenthesis in Python'
);

// 10. Python syntax error: else if instead of elif
const elseIf = validateLunaResponse(
  'Give me Python code',
  '```python\nx = 1\nif x > 0:\n    print("pos")\nelse if x < 0:\n    print("neg")\n```'
);
assert(
  !elseIf.valid && elseIf.issues[0].code === 'syntax_error',
  'Detects invalid Python "else if"'
);

// 11. Valid Python with triple-quoted docstring and multiline call passes
const multiline = validateLunaResponse(
  'Write a function to greet',
  '```python\ndef greet(\n    name: str,\n) -> str:\n    """Return a greeting."""\n    return f"Hello, {name}"\n```'
);
assert(multiline.valid, 'Multiline Python signature and docstring pass');

// 12. Valid Java brace balance passes; broken brace fails
const validJava = validateLunaResponse(
  'Convert to Java',
  '```java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println("hi }");\n    }\n}\n```'
);
assert(validJava.valid, 'Valid Java with brace inside string passes');

const brokenJava = validateLunaResponse(
  'Convert to Java',
  '```java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println("hi");\n    }\n```'
);
assert(
  !brokenJava.valid && brokenJava.issues[0].code === 'syntax_error',
  'Detects unclosed brace in Java'
);

// 13. Invalid JSON detected
const badJson = validateLunaResponse(
  'Give me JSON',
  '```json\n{ "name": "Luna", }\n```'
);
assert(
  !badJson.valid && badJson.issues[0].code === 'syntax_error',
  'Detects invalid JSON syntax'
);

// 14. Retry prompt includes original request & validation message
const retryPrompt = buildValidationRetryPrompt('Give me a Python calculator', stubProgram.issues);
assert(
  retryPrompt.includes('Give me a Python calculator') && retryPrompt.includes('no runnable top-level code'),
  'buildValidationRetryPrompt includes original request and error details'
);

// 15. extractCodeBlocks handles multiple blocks
const multi = extractCodeBlocks('```python\nx = 1\n```\ntext\n```java\nclass A {}\n```');
assert(multi.length === 2 && multi[0].language === 'python' && multi[1].language === 'java', 'Extracts multiple fenced code blocks');

console.log(`\n=== Test Summary: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
