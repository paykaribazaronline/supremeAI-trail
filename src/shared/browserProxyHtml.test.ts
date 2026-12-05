import { describe, expect, it } from 'vitest';
import {
  decodeBasicEntities,
  inlineProxiedStylesheets,
  isSafeNavigableHref,
  processProxiedHtml,
  resolveProxyParentOrigin,
  rewriteCssAssetUrls,
  stripHtmlTags,
} from './browserProxyHtml';

describe('browserProxyHtml sanitising helpers', () => {
  it('decodes entities in a single pass (no double-unescape)', () => {
    expect(decodeBasicEntities('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
    expect(decodeBasicEntities(' Tom &amp; Jerry &quot;x&quot; &#39;y&#39;&nbsp;')).toBe(
      `Tom & Jerry "x" 'y'`
    );
    expect(decodeBasicEntities('&unknown; &lt;b&gt;')).toBe('&unknown; <b>');
  });

  it('strips nested tag fragments until nothing can reassemble', () => {
    // The inner tags go first, the reassembled <script> pair is then removed too.
    expect(stripHtmlTags('<<b>script>alert(1)<</b>/script>')).toBe('alert(1)');
    expect(stripHtmlTags('a<b>b</b>c')).toBe('abc');
    expect(stripHtmlTags('x < y', ' ')).toBe('x   y');
    expect(stripHtmlTags('a > b')).toBe('a  b');
  });

  it('only allows http(s) navigation targets', () => {
    expect(isSafeNavigableHref('https://example.com/a')).toBe(true);
    expect(isSafeNavigableHref('http://example.com')).toBe(true);
    for (const bad of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'not a url',
    ]) {
      expect(isSafeNavigableHref(bad)).toBe(false);
    }
  });

  it('resolves parent origin in priority order', () => {
    expect(
      resolveProxyParentOrigin({
        originHeader: '',
        explicitParentOrigin: 'https://preview.example.app',
        refererHeader: 'https://other.example/page',
        fallbackOrigin: 'http://localhost:3000',
      })
    ).toBe('https://preview.example.app');

    expect(
      resolveProxyParentOrigin({
        originHeader: 'null',
        explicitParentOrigin: '',
        refererHeader: 'https://studio.example/workspace?tab=browser',
        fallbackOrigin: 'http://localhost:3000',
      })
    ).toBe('https://studio.example');
  });
});

describe('processProxiedHtml', () => {
  const base = 'https://example.com/page';
  const html = `<!doctype html><html><head><title>T</title></head><body>
    <a href="/ok">Go <b>here</b></a>
    <a href="javascript:alert(1)">js</a>
    <a href="data:text/html,hi">data</a>
    <a href="VBScript:x">vb</a>
    <p>Visible</p>
    <script>secret()</script >
    <style>.x{}</style foo>
  </body></html>`;

  it('drops unsafe links and keeps resolved http(s) ones', () => {
    const out = processProxiedHtml(html, base, 'example.com', 'https://studio.example');
    expect(out.extractedLinks).toEqual([{ href: 'https://example.com/ok', text: 'Go here' }]);
  });

  it('removes script/style bodies even with spaced or attributed end tags', () => {
    const out = processProxiedHtml(html, base, 'example.com', 'https://studio.example');
    expect(out.textPreview).toContain('Visible');
    expect(out.textPreview).not.toContain('secret()');
    expect(out.textPreview).not.toContain('.x{}');
    expect(out.textPreview).not.toMatch(/[<>]/);
  });

  it('cleans base/meta-refresh/crossorigin/integrity and injects nested-iframe-safe shims', () => {
    const messyHtml = `<!doctype html><html><head>
      <base href="/wrong/" />
      <meta http-equiv="refresh" content="0;url=/loop" />
      <link rel="stylesheet" href="//cdn.example.com/app.css" crossorigin="anonymous" integrity="sha384-abc" />
      <script src="//cdn.example.com/app.js" crossorigin integrity="sha256-xyz"></script>
    </head><body><img src="//cdn.example.com/pic.png" srcset="//cdn.example.com/pic@2x.png 2x" /></body></html>`;

    const out = processProxiedHtml(messyHtml, base, 'example.com', 'https://studio.example');
    expect(out.html).not.toContain('<base href="/wrong/"');
    expect(out.html).toContain('<base href="https://example.com/page" />');
    expect(out.html).toContain('<meta name="referrer" content="no-referrer" />');
    expect(out.html).not.toContain('http-equiv="refresh"');
    expect(out.html).not.toContain('crossorigin');
    expect(out.html).not.toContain('integrity=');
    expect(out.html).toContain('href="https://cdn.example.com/app.css"');
    expect(out.html).toContain('src="https://cdn.example.com/app.js"');
    expect(out.html).toContain('src="https://cdn.example.com/pic.png"');
    expect(out.html).toContain('srcset="https://cdn.example.com/pic@2x.png 2x"');
    expect(out.html).toContain('if(!window.parent||window.parent===window)return;');
    expect(out.html).toContain("Object.defineProperty(document,'cookie'");
  });
});

describe('inlineProxiedStylesheets & rewriteCssAssetUrls', () => {
  it('rewrites relative url() and @import references against the stylesheet URL', () => {
    const css = `
      @import "./tokens.css";
      .hero { background: url('../img/bg.png'); }
      .icon { mask-image: url(//cdn.example.com/i.svg); }
      .inline { background: url(data:image/svg+xml;base64,AAA); }
    `;
    const rewritten = rewriteCssAssetUrls(css, 'https://example.com/assets/css/main.css');
    expect(rewritten).toContain('@import "https://example.com/assets/css/tokens.css"');
    expect(rewritten).toContain('url("https://example.com/assets/img/bg.png")');
    expect(rewritten).toContain('url("https://cdn.example.com/i.svg")');
    expect(rewritten).toContain('url("data:image/svg+xml;base64,AAA")');
  });

  it('inlines allowed stylesheets, escapes </style>, and preserves failed links', async () => {
    const html = `<html><head>
      <link rel="stylesheet" href="/css/app.css" media="screen" />
      <link rel="stylesheet" href="https://blocked.internal/secret.css" />
    </head><body>Hi</body></html>`;

    const result = await inlineProxiedStylesheets(
      html,
      'https://example.com/docs/index.html',
      async (url) => {
        if (url.hostname === 'blocked.internal') return null;
        return new Response('body{background:url(../bg.jpg);}/*</style>*/', {
          status: 200,
          headers: { 'content-type': 'text/css; charset=utf-8' },
        });
      }
    );

    expect(result).toContain('<style data-proxied-href="https://example.com/css/app.css" media="screen">');
    expect(result).toContain('url("https://example.com/bg.jpg")');
    expect(result).toContain('<\\/style>');
    expect(result).toContain('href="https://blocked.internal/secret.css"');
  });
});
