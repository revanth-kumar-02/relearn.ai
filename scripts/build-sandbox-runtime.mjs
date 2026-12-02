import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';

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

// 4. Pre-compiled Tailwind CSS utility bundle for React sandbox workspace
const tailwindConfig = {
  content: [],
  safelist: [
    { pattern: /^(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|space-x|space-y)-(0|0\.5|1|1\.5|2|2\.5|3|4|5|6|8|10|12|16)$/ },
    { pattern: /^(w|h|min-h|max-w)-(full|screen|auto|fit|1\/2|1\/3|2\/3|4|5|6|8|10|12|16|20|24|32|48|64|72|80|96|sm|md|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl)$/ },
    { pattern: /^(flex|inline-flex|grid|inline-grid|block|inline-block|hidden)$/ },
    { pattern: /^grid-cols-(1|2|3|4|5|6|12)$/, variants: ['sm', 'md', 'lg'] },
    { pattern: /^col-span-(1|2|3|4|6|12)$/, variants: ['sm', 'md', 'lg'] },
    { pattern: /^(flex-row|flex-col|flex-wrap|flex-1|shrink-0|items-center|items-start|items-end|justify-between|justify-center|justify-end)$/ },
    { pattern: /^text-(xs|sm|base|lg|xl|2xl|3xl|4xl|left|center|right)$/ },
    { pattern: /^font-(normal|medium|semibold|bold|extrabold|mono|sans|serif)$/ },
    { pattern: /^(rounded|rounded-md|rounded-lg|rounded-xl|rounded-2xl|rounded-full)$/ },
    { pattern: /^(border|border-0|border-2|border-t|border-b)$/ },
    { pattern: /^(shadow|shadow-sm|shadow-md|shadow-lg|shadow-xl|overflow-hidden|overflow-auto|cursor-pointer|transition|transition-all)$/ },
    { pattern: /^(bg|text|border)-(white|black|transparent|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|emerald|teal|cyan|sky|blue|indigo|violet|purple|rose)-(50|100|200|300|400|500|600|700|800|900|950)$/, variants: ['hover'] },
    'bg-white', 'bg-black', 'text-white', 'text-black', 'mx-auto', 'antialiased',
  ],
  theme: { extend: {} },
  plugins: [],
};

const twResult = await postcss([tailwindcss(tailwindConfig)]).process(
  '@tailwind base;\n@tailwind components;\n@tailwind utilities;',
  { from: undefined }
);
fs.writeFileSync('public/sandbox/tailwind.css', twResult.css);

console.log('tailwind.css:', twResult.css.length, 'bytes');
console.log('react-runtime.js:', fs.statSync('public/sandbox/react-runtime.js').size, 'bytes');
console.log('ts-transpiler.js:', fs.statSync('public/sandbox/ts-transpiler.js').size, 'bytes');
