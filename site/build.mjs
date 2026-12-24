// Builds the site into dist/. The docs pages come from ../docs and the example
// pipelines from ../examples, so the site can't drift from the project.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { Marked } from 'marked';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import go from 'highlight.js/lib/languages/go';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import yaml from 'highlight.js/lib/languages/yaml';

for (const [name, lang] of Object.entries({ bash, go, javascript, json, yaml })) hljs.registerLanguage(name, lang);
hljs.registerAliases(['js'], { languageName: 'javascript' });

const at = (path) => new URL(path, import.meta.url);
const read = (path) => readFile(at(path), 'utf8');
const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The public address, used in link previews, the sitemap and by search engines.
const origin = 'https://forge.seventhlayer.ca';

const DOCS = [
  ['pipeline-reference', 'Pipeline reference', 'Every key you can use in a pipeline file, with defaults and examples.'],
  ['cli', 'CLI reference', 'Every command and flag, plus the settings in forge.yaml.'],
  ['troubleshooting', 'Troubleshooting', 'Error messages you might meet, and what to do about them.'],
  ['security', 'Security', 'What Forge protects you from, and what it doesn’t.'],
  ['architecture', 'Architecture', 'How the pieces fit together, and why they’re built that way.'],
  ['api', 'API reference', 'The REST endpoints and live streams behind the dashboard.'],
];

const EXAMPLES = [
  ['basic', 'Basic'], ['parallel', 'Parallel jobs'], ['conditional', 'Conditions and approval'],
  ['failure-handling', 'Handling failures'], ['docker', 'Containers'], ['secrets', 'Secrets'],
];

const code = (text, lang) => {
  const html = hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang }).value : escape(text);
  return `<div class="code"${html && hljs.getLanguage(lang) ? ' data-copy' : ''}><pre tabindex="0"><code>${html}</code></pre></div>`;
};

const slug = (text) => text.toLowerCase().replace(/<[^>]+>|&[^;]+;/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');

function renderDoc(markdown) {
  const seen = new Map();
  const toc = [];
  const md = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        let id = slug(text);
        const n = seen.get(id) || 0;
        seen.set(id, n + 1);
        if (n) id += `-${n}`;
        if (depth === 2) toc.push([id, text]);
        return depth === 1 ? `<h1>${text}</h1>\n` : `<h${depth} id="${id}"><a href="#${id}">${text}</a></h${depth}>\n`;
      },
      code: ({ text, lang }) => code(text, lang),
      link({ href, tokens }) {
        const to = href.replace(/^([a-z-]+)\.md(#.*)?$/, '/docs/$1$2');
        return `<a href="${escape(to)}">${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });
  const html = md.parse(markdown)
    .replaceAll('<table>', '<div class="table" tabindex="0"><table>').replaceAll('</table>', '</table></div>')
    .replace(/<thead>\s*<tr>\s*(<th>\s*<\/th>\s*)+<\/tr>\s*<\/thead>/g, '');
  return { html, toc };
}

// Browsers keep styles, scripts and pictures for hours. A fingerprint of the file
// in each link means a changed file is fetched at once, along with the new page.
const versions = new Map();
for (const file of await readdir(at('src/'), { recursive: true })) {
  if (/\.(css|js|webp|png|svg)$/.test(file)) {
    versions.set(`/${file}`, createHash('sha256').update(await readFile(at(`src/${file}`))).digest('hex').slice(0, 8));
  }
}
const versioned = (path) => {
  if (!versions.has(path)) throw new Error(`${path} is linked but isn't in site/src`);
  return `${path}?v=${versions.get(path)}`;
};

const layout = await read('src/layout.html');
const page = ({ path, title, description, body, bodyClass = '', noindex = false }) => {
  const url = `${origin}${path}`;
  const meta = [
    !noindex && `<link rel="canonical" href="${url}">`,
    noindex && '<meta name="robots" content="noindex">',
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${origin}${versioned('/og.png')}">`,
    '<meta name="twitter:card" content="summary_large_image">',
  ].filter(Boolean).join('\n  ');
  const slots = { title: escape(title), description: escape(description), meta, body, bodyClass };
  return layout.replace(/\{\{(\w+)\}\}/g, (_, key) => slots[key])
    .replace(/(<(?:link|script|img)\b[^>]*?\b(?:href|src)=")(\/[^"]+\.(?:css|js|webp|png|svg))"/g, (_, tag, path) => `${tag}${versioned(path)}"`);
};

await rm(at('dist/'), { recursive: true, force: true });
await mkdir(at('dist/docs/'), { recursive: true });
await mkdir(at('dist/fonts/'));
for (const file of await readdir(at('src/'))) {
  if (!file.endsWith('.html')) await cp(at(`src/${file}`), at(`dist/${file}`), { recursive: true });
}
for (const font of ['archivo/files/archivo-latin-wdth-normal', 'martian-mono/files/martian-mono-latin-wdth-normal']) {
  await cp(at(`node_modules/@fontsource-variable/${font}.woff2`), at(`dist/fonts/${font.split('/').pop()}.woff2`));
}

// Home
const examples = await Promise.all(EXAMPLES.map(async ([file, label]) => {
  const text = await read(`../examples/${file}.yml`);
  return { file, label, html: code(text.replace(/^(#.*\n)+\n/, '').trimEnd(), 'yaml') };
}));
const home = (await read('src/index.html'))
  .replace('{{exampleTabs}}', examples.map((e, i) => `<button type="button" role="tab" id="tab-${e.file}" aria-controls="ex-${e.file}" aria-selected="${!i}"${i ? ' tabindex="-1"' : ''}>${e.label}</button>`).join('\n          '))
  .replace('{{examplePanels}}', () => examples.map((e, i) => `<div role="tabpanel" id="ex-${e.file}" aria-labelledby="tab-${e.file}"${i ? ' hidden' : ''}>${e.html}</div>`).join('\n'))
  .replace(/<code-block lang="(\w+)">\n?([\s\S]*?)\n?<\/code-block>/g, (_, lang, text) => code(text, lang));
await writeFile(at('dist/index.html'), page({
  path: '/', title: 'Forge: a CI/CD runner that lives on your machine', bodyClass: 'home',
  description: 'Forge runs your build-and-test pipelines on your own computer. Write them in YAML, run jobs in parallel, and read every log and artifact. Free and open source.',
  body: home,
}));

// Docs
const nav = (current) => `<nav class="doc-nav" aria-label="Docs">
      <a href="/docs"${current ? '' : ' aria-current="page"'}>Overview</a>
      ${DOCS.map(([file, title]) => `<a href="/docs/${file}"${file === current ? ' aria-current="page"' : ''}>${title}</a>`).join('\n      ')}
    </nav>`;
for (const [i, [file, title, description]] of DOCS.entries()) {
  const { html, toc } = renderDoc(await read(`../docs/${file}.md`));
  const next = DOCS[i + 1];
  await writeFile(at(`dist/docs/${file}.html`), page({
    path: `/docs/${file}`, title: `${title} | Forge docs`, description, bodyClass: 'docs',
    body: `<main id="main" class="doc-grid">
    ${nav(file)}
    <article class="prose">
${html}${next ? `<p class="doc-next">Next: <a href="/docs/${next[0]}">${next[1]}</a></p>` : ''}
    </article>
    <aside class="doc-toc"><nav aria-label="On this page"><p>On this page</p>${toc.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav></aside>
  </main>`,
  }));
}
await writeFile(at('dist/docs/index.html'), page({
  path: '/docs', title: 'Docs | Forge', description: 'Guides and reference for Forge: pipelines, commands, security and troubleshooting.', bodyClass: 'docs',
  body: `<main id="main" class="doc-grid doc-grid-index">
    ${nav('')}
    <article class="prose">
      <h1>Docs</h1>
      <p>New to Forge? Start with <a href="/#set-up">setting it up</a>, which takes a few minutes. These pages cover the rest.</p>
      <ul class="doc-list">
        ${DOCS.map(([file, title, d]) => `<li><a href="/docs/${file}">${title}</a><span>${d}</span></li>`).join('\n        ')}
      </ul>
    </article>
  </main>`,
}));

await writeFile(at('dist/404.html'), page({
  path: '/404', title: 'Page not found | Forge', description: 'That page doesn’t exist.', noindex: true,
  body: `<main id="main" class="lost">
    <h1>Page not found</h1>
    <p>That address doesn’t match anything here. Try the <a href="/">homepage</a> or the <a href="/docs">docs</a>.</p>
  </main>`,
}));

const paths = ['/', '/docs', ...DOCS.map(([file]) => `/docs/${file}`)];
await writeFile(at('dist/robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
await writeFile(at('dist/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${origin}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Built ${paths.length} pages into site/dist`);
