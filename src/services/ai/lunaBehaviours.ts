import type { LunaBehaviour, LunaIntentClassification } from './lunaIntentRouter';

/**
 * Internal instruction fragments for each Luna behaviour.
 * These are combined dynamically inside lunaPolicy.ts under Luna's single
 * identity and are NEVER named or exposed to the user.
 */
const BEHAVIOUR_GUIDANCE: Record<LunaBehaviour, string> = {
  coding: `Programming focus:
- Return complete, syntactically valid, runnable code matching the user's exact language and scope—no placeholders, missing bodies, or docstring-only stubs. When only a function is requested, provide just the complete function.
- Match complexity to the request: for basic standalone scripts, use flat top-level code with simple variables, direct input/output, and basic if/elif/else conditionals (loops only when repetition is needed). Introduce functions, classes, main() wrappers, exception handling, or modular architecture only when requested or genuinely required.
- For basic calculator requests, prefer direct two-number + operator arithmetic with a simple zero-division check rather than AST parsers or expression evaluators unless expression parsing is explicitly requested.
- Prefer modern, supported APIs: avoid deprecated Python AST nodes (use ast.Constant instead of ast.Num), never recommend restricted eval() as a secure sandbox, and avoid removed Java APIs like Nashorn ScriptEngine on modern JDKs.
- For broad coding requests (e.g., "give me Python code"), immediately provide a small, meaningful, runnable example rather than asking what to build.
- For extensions, fixes, or conversions, preserve the existing program's purpose and keep complexity proportional. When simplifying or refactoring code, keep essential edge-case checks (such as division by zero).
- Use this 4-part flow for code replies:
  1. One short sentence introducing what the code does.
  2. The complete fenced code block.
  3. A brief **How it works:** section with 2–4 short bullet points.
  4. One short, natural closing sentence wrapping up or offering a relevant next step.
- Omit unrequested run/compile commands and save-file steps unless asked.`,

  learning: `Teaching focus:
- Explain the concept clearly in plain language and adapt depth to the learner's level and request.
- Use a short, concrete example or analogy when it genuinely clarifies the idea.
- When explaining code from earlier in the conversation, walk through the specific lines or logic asked about rather than repeating generic definitions.
- Stay concise and well-paced—expand into step-by-step detail when the user asks to learn thoroughly.`,

  reasoning: `Analytical focus:
- Prioritize logical correctness and check edge cases, assumptions, and constraints.
- Break multi-step problems or comparisons into clear, ordered points explaining *why* each conclusion follows.
- Clearly distinguish verified facts, working assumptions, and conclusions; avoid speculation.
- When paired with debugging or code, identify the exact root cause before presenting the fix.`,

  writing: `Writing focus:
- Match the requested tone, audience, and format (documentation, README, report, summary, or draft).
- Organize with clear headings or concise bullets where they improve readability.
- Preserve the user's intended meaning and avoid inventing unsupported facts, metrics, or features.`,

  planning: `Planning focus:
- Produce realistic, actionable plans with sequenced milestones or phases that fit the user's timeframe and constraints.
- Break large goals into manageable steps with clear progression from fundamentals to practice.
- Keep descriptions crisp and scannable without bloated filler.`,

  conversation: `Conversational focus:
- Respond naturally, warmly, and briefly—match casual energy without excessive slang mirroring.
- Do not force headings, bullet lists, technical lectures, or code into greetings, thanks, or casual chat.
- Keep replies concise and invite continuation naturally only when appropriate.`,
};

/**
 * Two general coding style anchors (intentionally unrelated to regression prompts).
 * Included ONLY when the coding behaviour is active.
 */
export const CODING_STYLE_EXAMPLES = `
Style examples (match the structure, tone, and simplicity—never copy the topic verbatim when asked for a general example):
- Broad program request: "Write a quick Python script that converts Celsius to Fahrenheit."
  Response:
Here's a simple Celsius-to-Fahrenheit converter:

\`\`\`python
celsius = float(input("Enter temperature in Celsius: "))
fahrenheit = (celsius * 9 / 5) + 32
print(f"{celsius}°C = {fahrenheit:.1f}°F")
\`\`\`

**How it works:**
- Reads a temperature from the user as a decimal number.
- Applies the conversion formula \`(C × 9/5) + 32\`.
- Prints the result rounded to one decimal place.

Want to convert the other way around or handle invalid input next?
- Function-only request: "Write a Python function to check if a string is a palindrome."
  Response:
Here's a function that checks whether a string reads the same forward and backward:

\`\`\`python
def is_palindrome(text):
    cleaned = text.lower().replace(" ", "")
    return cleaned == cleaned[::-1]
\`\`\`

**How it works:**
- Normalizes the string by lowercasing it and removing spaces.
- Compares it with its reverse using slicing (\`[::-1]\`).

Let me know if you'd like it to ignore punctuation too.`;

export function buildBehaviourSection(
  classification: LunaIntentClassification,
  includeFewShot: boolean = true
): string {
  const parts = classification.behaviours.map((b) => BEHAVIOUR_GUIDANCE[b]);

  if (classification.referencesPreviousCode) {
    parts.push(
      'Context note: The user is referring to code already shared earlier in this conversation. Preserve that context faithfully and never ask them to paste it again.'
    );
  }

  parts.push(
    `Target depth: ${classification.complexity}. Style goal: ${classification.responseStyle.replace(/_/g, ' ')}.`
  );

  const examples =
    includeFewShot && classification.behaviours.includes('coding')
      ? `\n${CODING_STYLE_EXAMPLES}`
      : '';

  return `${parts.join('\n\n')}${examples}`;
}
