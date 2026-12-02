/**
 * Isolated Web Worker for SQLite-WASM (sql.js) execution.
 * Runs real SQL queries in-memory in the browser with zero backend cost.
 */

const SQLJS_CDN_URL = 'https://esm.sh/sql.js@1.12.0';
const SQLJS_WASM_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.12.0/';

let sqlEnginePromise: Promise<any> | null = null;

async function getSqlEngine() {
  if (!sqlEnginePromise) {
    sqlEnginePromise = (async () => {
      const mod = await import(/* @vite-ignore */ SQLJS_CDN_URL);
      const initSqlJs = mod.default || mod;
      return initSqlJs({
        locateFile: (file: string) => `${SQLJS_WASM_BASE}${file}`,
      });
    })();
  }
  return sqlEnginePromise;
}

function seedDefaultSchema(db: any) {
  db.run(`
    CREATE TABLE IF NOT EXISTS students (id INTEGER PRIMARY KEY, name TEXT, track TEXT, xp INTEGER);
    INSERT INTO students (id, name, track, xp) VALUES
      (1, 'Aarav', 'Python', 1420),
      (2, 'Maya', 'Fullstack', 2180),
      (3, 'Liam', 'Data Science', 1850);

    CREATE TABLE IF NOT EXISTS courses (id INTEGER PRIMARY KEY, title TEXT, difficulty TEXT);
    INSERT INTO courses (id, title, difficulty) VALUES
      (1, 'Algorithms & Data Structures', 'Intermediate'),
      (2, 'SQL & Relational Modeling', 'Beginner'),
      (3, 'Systems in C++', 'Advanced');
  `);
}

self.onmessage = async (event: MessageEvent<{ code: string }>) => {
  const { code } = event.data;

  try {
    const SQL = await getSqlEngine();
    const db = new SQL.Database();
    seedDefaultSchema(db);

    const results = db.exec(code);
    const rows: Record<string, unknown>[] = [];
    const outputLines: string[] = [];

    if (results.length > 0) {
      const lastResult = results[results.length - 1];
      const { columns, values } = lastResult;

      for (const rowVals of values) {
        const rowObj: Record<string, unknown> = {};
        columns.forEach((col: string, idx: number) => {
          rowObj[col] = rowVals[idx];
        });
        rows.push(rowObj);
      }

      outputLines.push(columns.join(' | '));
      outputLines.push(columns.map(() => '---').join(' | '));
      for (const rowVals of values.slice(0, 100)) {
        outputLines.push(rowVals.map((v: unknown) => (v === null ? 'NULL' : String(v))).join(' | '));
      }
      if (values.length > 100) {
        outputLines.push(`... (${values.length - 100} more rows)`);
      }
    } else {
      outputLines.push('Query executed successfully (0 rows returned).');
    }

    db.close();

    self.postMessage({
      stdout: outputLines.join('\n'),
      stderr: '',
      exitCode: 0,
      rows,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({
      stdout: '',
      stderr: `SQL Error: ${message}`,
      exitCode: 1,
      rows: [],
    });
  }
};
