import assert from 'node:assert/strict';
import { detectProgrammingLanguage } from '../languageDetector';

// 1. JS -> HTML
{
  const res = detectProgrammingLanguage(
    '<!DOCTYPE html>\n<html>\n<body>\n<h1>Hello</h1>\n</body>\n</html>',
    'javascript'
  );
  assert.equal(res.language, 'html');
  assert.equal(res.shouldSwitch, true);
}

// 2. HTML -> JS
{
  const res = detectProgrammingLanguage(
    'const scores = [88, 94, 79];\nconst avg = scores.reduce((a, b) => a + b, 0) / scores.length;\nconsole.log(avg);',
    'html'
  );
  assert.equal(res.language, 'javascript');
  assert.equal(res.shouldSwitch, true);
}

// 3. JS -> Python
{
  const res = detectProgrammingLanguage(
    'def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        print(a)\n        a, b = b, a + b',
    'javascript'
  );
  assert.equal(res.language, 'python');
  assert.equal(res.shouldSwitch, true);
}

// 4. Python -> SQL
{
  const res = detectProgrammingLanguage(
    'SELECT id, name, track FROM students WHERE xp >= 1500 ORDER BY xp DESC;',
    'python'
  );
  assert.equal(res.language, 'sql');
  assert.equal(res.shouldSwitch, true);
}

// 5. JS -> C++
{
  const res = detectProgrammingLanguage(
    '#include <iostream>\nusing namespace std;\nint main() {\n    cout << "Hello" << endl;\n    return 0;\n}',
    'javascript'
  );
  assert.equal(res.language, 'cpp');
  assert.equal(res.shouldSwitch, true);
}

// 6. JS -> Rust
{
  const res = detectProgrammingLanguage(
    'fn main() {\n    let mut count = 0;\n    count += 1;\n    println!("Count: {}", count);\n}',
    'javascript'
  );
  assert.equal(res.language, 'rust');
  assert.equal(res.shouldSwitch, true);
}

// 7. Ambiguous / short snippet -> no switch
{
  const res = detectProgrammingLanguage('x = 1\ny = 2', 'javascript');
  assert.equal(res.shouldSwitch, false);
}

// 8. HTML inside JS string -> stays JS (no false positive to HTML)
{
  const res = detectProgrammingLanguage(
    'const page = `<!DOCTYPE html><html><body><h1>Hi</h1></body></html>`;\nconst el = document.getElementById("app");\nconsole.log(page);',
    'javascript'
  );
  assert.equal(res.language, 'javascript');
  assert.equal(res.shouldSwitch, false);
}

// 9. SQL inside Python string -> stays Python (no false positive to SQL)
{
  const res = detectProgrammingLanguage(
    'def get_users():\n    query = "SELECT * FROM users WHERE active = 1 ORDER BY id DESC"\n    print(query)',
    'python'
  );
  assert.equal(res.language, 'python');
  assert.equal(res.shouldSwitch, false);
}

// 10. pip install shell command -> ignored
{
  const res = detectProgrammingLanguage('pip install numpy pandas matplotlib seaborn', 'javascript');
  assert.equal(res.shouldSwitch, false);
}

// 11. Empty / whitespace -> no switch
{
  const res = detectProgrammingLanguage('   \n  \t  ', 'javascript');
  assert.equal(res.shouldSwitch, false);
}

// 12. JS -> TypeScript
{
  const res = detectProgrammingLanguage(
    'interface User {\n  id: number;\n  name: string;\n}\nconst greet = (u: User): string => `Hi ${u.name}`;\nconsole.log(greet({ id: 1, name: "Maya" }));',
    'javascript'
  );
  assert.equal(res.language, 'typescript');
  assert.equal(res.shouldSwitch, true);
}

// 13. JS -> C
{
  const res = detectProgrammingLanguage(
    '#include <stdio.h>\nint main() {\n    printf("Hello C\\n");\n    return 0;\n}',
    'javascript'
  );
  assert.equal(res.language, 'c');
  assert.equal(res.shouldSwitch, true);
}

// 14. JS -> Java
{
  const res = detectProgrammingLanguage(
    'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello Java");\n    }\n}',
    'javascript'
  );
  assert.equal(res.language, 'java');
  assert.equal(res.shouldSwitch, true);
}

// 15. JS -> Go
{
  const res = detectProgrammingLanguage(
    'package main\nimport "fmt"\nfunc main() {\n    msg := "Hello Go"\n    fmt.Println(msg)\n}',
    'javascript'
  );
  assert.equal(res.language, 'go');
  assert.equal(res.shouldSwitch, true);
}

// 16. JS -> React
{
  const res = detectProgrammingLanguage(
    "import { useState } from 'react';\nexport default function App() {\n  const [count, setCount] = useState(0);\n  return (\n    <button className=\"btn\" onClick={() => setCount(c => c + 1)}>Count: {count}</button>\n  );\n}",
    'javascript'
  );
  assert.equal(res.language, 'react');
  assert.equal(res.shouldSwitch, true);
}

console.log('ALL LANGUAGE DETECTOR TESTS PASSED (16/16 SCENARIOS)');
