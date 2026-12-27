// Readers never see our internal notes or a cut-off answer (owner, 23 Dec 2026).
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const fail = [];
// The labels our own templates print on review pages; on a public page each is a leak.
const INTERNAL = ['<strong>Scheduled:</strong>', '<strong>Status:</strong>', '<strong>Query cluster:</strong>', ' words</strong>'];

const sources = [];
for (const dir of ['content/insights', 'content/white-papers']) {
  for (const f of fs.readdirSync(path.join(root, dir)).filter(x => x.endsWith('.md'))) {
    const file = `${dir}/${f}`;
    const m = fs.readFileSync(path.join(root, file), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (!m) { fail.push(`${file}: front matter not read`); continue; }
    const meta = JSON.parse(m[1]);
    const section = m[2].replace(/\r/g, '').match(/^## Quick answer\n\n([\s\S]*?)(?=\n## |$(?![\s\S]))/m);
    // The stored quick answer feeds the page, the answers file and the schema: it must be the whole section.
    if (section && meta.quickAnswer !== section[1].trim()) fail.push(`${file}: quickAnswer is not the body's full "Quick answer" section (cut off or changed)`);
    sources.push({ file, meta, folder: dir.split('/')[1] });
  }
}

// One boilerplate answer under many titles answers none of them: take each title out, then no two may match.
const seen = new Map();
for (const { file, meta } of sources) {
  const rest = String(meta.quickAnswer || '').split(meta.title).join('').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!rest) fail.push(`${file}: no quick answer`);
  else if (seen.has(rest)) fail.push(`${file}: same quick answer as ${seen.get(rest)}`);
  else seen.set(rest, file);
}

const pages = [];
for (const dir of ['dist/resources']) {
  const walk = d => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.html') && pages.push(path.join(d, e.name)); };
  walk(path.join(root, dir));
}
let articles = 0;
for (const page of pages) {
  const html = fs.readFileSync(page, 'utf8');
  const rel = path.relative(root, page);
  for (const label of INTERNAL) if (html.includes(label)) fail.push(`${rel}: shows an internal note (${label.replace(/<[^>]*>/g, '').trim()})`);
  const item = sources.find(s => rel === `dist/resources/${s.folder}/${s.meta.slug}/index.html`);
  if (!item) continue;
  articles += 1;
  if (item.meta.queryClusterId && html.replace(/<script[\s\S]*?<\/script>/g, '').includes(item.meta.queryClusterId)) fail.push(`${rel}: shows the query cluster id`);
  const headings = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map(h => h[1].trim());
  const answers = headings.filter(h => /quick answer/i.test(h)).length;
  if (answers > 1) fail.push(`${rel}: prints the quick answer heading ${answers} times`);
  // Search check b3: article section headings are the questions people ask.
  for (const h of headings) if (!h.endsWith('?')) fail.push(`${rel}: heading is not a question: "${h}"`);
}
if (!articles) fail.push('no built resource article was read (run the build first)');
if (fail.length) { for (const f of fail) console.error(`FAIL: ${f}`); process.exit(1); }
console.log(`PASS: ${pages.length} public resource pages (${articles} articles) show no internal notes or cut-off answers`);
