import esbuild from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('public/sandbox', { recursive: true });

esbuild.buildSync({
  stdin: {
    contents: `
      import * as React from 'react';
      import * as ReactDOMClient from 'react-dom/client';
      import * as JsxRuntime from 'react/jsx-runtime';
      window.React = React;
      window.ReactDOM = Object.assign({}, ReactDOMClient);
      window.__ReactJsxRuntime = JsxRuntime;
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

esbuild.buildSync({
  stdin: {
    contents: `
      import ts from 'typescript';
      export { ts };
      export default ts;
    `,
    resolveDir: process.cwd(),
    loader: 'js',
  },
  bundle: true,
  minify: true,
  format: 'esm',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/sandbox/ts-transpiler.js',
});

console.log('react-runtime.js:', fs.statSync('public/sandbox/react-runtime.js').size, 'bytes');
console.log('ts-transpiler.js:', fs.statSync('public/sandbox/ts-transpiler.js').size, 'bytes');
