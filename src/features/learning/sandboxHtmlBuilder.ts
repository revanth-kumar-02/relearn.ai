const HTML_CSP_META =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https:; font-src https: data:; script-src 'unsafe-inline' 'unsafe-eval'; img-src https: data: blob:; connect-src 'none';">`;

function buildIframeBridgeScript(): string {
  return `
    <script>
      var _log = console.log;
      var _error = console.error;
      var _warn = console.warn;
      console.log = function() {
        var args = Array.prototype.slice.call(arguments);
        window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'log', message: args.join(' ') }, '*');
        _log.apply(console, args);
      };
      console.error = function() {
        var args = Array.prototype.slice.call(arguments);
        window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'error', message: args.join(' ') }, '*');
        _error.apply(console, args);
      };
      console.warn = function() {
        var args = Array.prototype.slice.call(arguments);
        window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'warn', message: args.join(' ') }, '*');
        _warn.apply(console, args);
      };
      window.onerror = function(msg, url, line) {
        window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'error', message: msg + ' (Line: ' + line + ')' }, '*');
      };
      (function() {
        var rafId = null;
        function reportMetrics() {
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(function() {
            var vw = window.innerWidth;
            var vh = window.innerHeight;
            var doc = document.documentElement;
            var sw = doc ? doc.scrollWidth : vw;
            var sh = doc ? doc.scrollHeight : vh;
            var hasOverflow = sw > vw + 1;
            var overflowing = [];
            if (hasOverflow && document.body) {
              var nodes = document.body.querySelectorAll('*');
              var limit = Math.min(nodes.length, 1500);
              for (var i = 0; i < limit && overflowing.length < 5; i++) {
                var el = nodes[i];
                var r = el.getBoundingClientRect();
                if (r.width > 0 && r.right > vw + 1) {
                  var tag = el.tagName.toLowerCase();
                  var cls = typeof el.className === 'string' && el.className.trim()
                    ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
                    : '';
                  overflowing.push(tag + (el.id ? '#' + el.id : cls));
                }
              }
            }
            window.parent.postMessage({
              type: 'VIEWPORT_METRICS',
              viewportWidth: vw,
              viewportHeight: vh,
              scrollWidth: sw,
              scrollHeight: sh,
              hasOverflow: hasOverflow,
              overflowingSelectors: overflowing
            }, '*');
          });
        }
        window.addEventListener('load', reportMetrics);
        window.addEventListener('resize', reportMetrics);
        if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
          new ResizeObserver(reportMetrics).observe(document.documentElement);
        }
      })();
    </script>
  `;
}

export function buildHtmlSandboxDoc(code: string): string {
  return `${HTML_CSP_META}${buildIframeBridgeScript()}${code}`;
}

export function buildSandboxErrorDoc(message: string): string {
  const escaped = message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `${HTML_CSP_META}<style>body{margin:0;font-family:monospace;padding:12px;background:#fef2f2;color:#b91c1c;white-space:pre-wrap;font-size:12px;}</style><div>${escaped}</div>`;
}

export function buildReactSandboxDoc(
  runtimeBundle: string,
  compiledJs: string,
  packageBundles: string[] = [],
  tailwindCss = ''
): string {
  const safeRuntime = runtimeBundle.replace(/<\/script/gi, '<\\/script');
  const safePackages = packageBundles
    .map((pkgCode) => `<script>${pkgCode.replace(/<\/script/gi, '<\\/script')}</script>`)
    .join('\n');
  const safeCss = tailwindCss.replace(/<\/style/gi, '<\\/style');
  const safeCompiled = JSON.stringify(compiledJs).replace(/<\/script/gi, '<\\/script');

  return `${HTML_CSP_META}
    <style>${safeCss}</style>
    <style>
      body { margin: 0; font-family: system-ui, -apple-system, sans-serif; }
      #__relearn_err { color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; padding: 12px; margin: 12px; border-radius: 8px; font-family: monospace; font-size: 12px; white-space: pre-wrap; }
    </style>
    ${buildIframeBridgeScript()}
    <div id="root"></div>
    <script>${safeRuntime}</script>
    ${safePackages}
    <script>
      (function() {
        function showErr(err) {
          var pre = document.createElement('pre');
          pre.id = '__relearn_err';
          pre.textContent = String(err && err.stack ? err.stack : err);
          document.body.appendChild(pre);
          console.error(err && err.message ? err.message : String(err));
        }
        try {
          if (!window.React || !window.ReactDOM) {
            throw new Error('Local React runtime failed to initialize.');
          }
          var React = window.React;
          var ReactDOM = window.ReactDOM;

          var ErrorBoundary = (function() {
            function EB(props) {
              React.Component.call(this, props);
              this.state = { error: null };
            }
            EB.prototype = Object.create(React.Component.prototype);
            EB.prototype.constructor = EB;
            EB.getDerivedStateFromError = function(error) { return { error: error }; };
            EB.prototype.componentDidCatch = function(error) { console.error(error && error.message ? error.message : String(error)); };
            EB.prototype.render = function() {
              if (this.state.error) {
                return React.createElement('pre', { id: '__relearn_err' }, String(this.state.error.stack || this.state.error));
              }
              return this.props.children;
            };
            return EB;
          })();

          var mod = { exports: {} };
          var req = function(name) {
            if (name === 'react') return React;
            if (name === 'react-dom' || name === 'react-dom/client') return ReactDOM;
            if (name === 'react/jsx-runtime') return window.__ReactJsxRuntime || React;
            if (window.__RelearnModules && window.__RelearnModules[name]) {
              return window.__RelearnModules[name];
            }
            throw new Error('Missing package in React sandbox: "' + name + '"');
          };

          var compiledCode = ${safeCompiled};
          var fn = new Function('require', 'module', 'exports', 'React', 'ReactDOM', compiledCode);
          fn(req, mod, mod.exports, React, ReactDOM);

          var Comp = mod.exports && mod.exports.default ? mod.exports.default : mod.exports;
          if (typeof Comp === 'function') {
            var rootEl = document.getElementById('root');
            if (window.__relearnRoot && typeof window.__relearnRoot.unmount === 'function') {
              window.__relearnRoot.unmount();
            }
            window.__relearnRoot = ReactDOM.createRoot(rootEl);
            window.__relearnRoot.render(
              React.createElement(ErrorBoundary, null, React.createElement(Comp))
            );
          } else {
            console.warn('No default export or App component found.');
          }
        } catch (err) {
          showErr(err);
        }
      })();
    </script>`;
}
