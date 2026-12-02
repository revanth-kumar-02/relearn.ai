import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync('public/sandbox/pkgs', { recursive: true });

// 1. Core React 19 + ReactDOM 19 runtime
esbuild.buildSync({
  stdin: {
    contents: `
      import * as React from 'react';
      import * as ReactDOMClient from 'react-dom/client';
      import * as JsxRuntime from 'react/jsx-runtime';
      window.React = React;
      window.ReactDOM = Object.assign({}, ReactDOMClient);
      window.__ReactJsxRuntime = JsxRuntime;
      window.__RelearnModules = window.__RelearnModules || {};
    `,
    resolveDir: process.cwd(),
    loader: 'js',
  },
  bundle: true,
  minify: true,
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/sandbox/react-runtime.js',
});

// 2. Local TypeScript 5 transpiler (IIFE for Worker)
esbuild.buildSync({
  stdin: {
    contents: `
      import ts from 'typescript';
      globalThis.ts = ts;
    `,
    resolveDir: process.cwd(),
    loader: 'js',
  },
  bundle: true,
  minify: true,
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/sandbox/ts-transpiler.js',
});

// 3. Extensible third-party React ecosystem packages sharing window.React / window.ReactDOM
const SANDBOX_PACKAGES = [
  'recharts',
  'lucide-react',
  'framer-motion',
  'react-router-dom',
];

const sharedReactPlugin = {
  name: 'shared-react-globals',
  setup(build) {
    build.onResolve({ filter: /^react(-dom(\/client)?|\/jsx-runtime)?$/ }, (args) => ({
      path: args.path,
      namespace: 'shared-react',
    }));
    build.onLoad({ filter: /.*/, namespace: 'shared-react' }, (args) => {
      if (args.path === 'react') {
        return { contents: 'module.exports = window.React;', loader: 'js' };
      }
      if (args.path === 'react-dom' || args.path === 'react-dom/client') {
        return { contents: 'module.exports = window.ReactDOM;', loader: 'js' };
      }
      if (args.path === 'react/jsx-runtime') {
        return { contents: 'module.exports = window.__ReactJsxRuntime;', loader: 'js' };
      }
      return null;
    });
  },
};

const manifest = { packages: {} };

for (const pkgName of SANDBOX_PACKAGES) {
  const pkgJsonPath = path.resolve('node_modules', pkgName, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    console.warn(`Skipping ${pkgName}: not installed in node_modules`);
    continue;
  }
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const safeFile = `${pkgName.replace(/[^a-zA-Z0-9._-]/g, '_')}.js`;
  const outPath = path.join('public/sandbox/pkgs', safeFile);

  await esbuild.build({
    stdin: {
      contents: `
        import * as mod from ${JSON.stringify(pkgName)};
        window.__RelearnModules = window.__RelearnModules || {};
        window.__RelearnModules[${JSON.stringify(pkgName)}] = mod;
      `,
      resolveDir: process.cwd(),
      loader: 'js',
    },
    bundle: true,
    minify: true,
    format: 'iife',
    plugins: [sharedReactPlugin],
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: outPath,
  });

  const bytes = fs.statSync(outPath).size;
  manifest.packages[pkgName] = {
    version: pkgJson.version,
    file: `/sandbox/pkgs/${safeFile}`,
    bytes,
  };
  console.log(`Bundled ${pkgName}@${pkgJson.version} -> ${outPath} (${bytes} bytes)`);
}

fs.writeFileSync('public/sandbox/manifest.json', JSON.stringify(manifest, null, 2));
console.log('react-runtime.js:', fs.statSync('public/sandbox/react-runtime.js').size, 'bytes');
console.log('ts-transpiler.js:', fs.statSync('public/sandbox/ts-transpiler.js').size, 'bytes');
