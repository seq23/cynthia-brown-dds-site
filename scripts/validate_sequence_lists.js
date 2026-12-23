// Steps and compared options stay lists (Search Readiness d2): these passages were once one paragraph.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const LISTS = [
  ['dist/resources/insights/whitening-veneers-bonding/index.html', 'ul', 'Whitening may not change the color', 4],
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ol', 'Start with the foundation.', 5],
  ['dist/questions/why-is-dental-anxiety-so-common/index.html', 'ul', 'Start by acknowledging your feelings', 4],
];
let failed = false;
for (const [file, tag, first, count] of LISTS) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) { console.error(`FAIL: ${file} is not built`); failed = true; continue; }
  const lists = fs.readFileSync(full, 'utf8').match(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, 'g')) || [];
  const hit = lists.find(l => l.includes(`<li>${first}`));
  if (!hit || hit.split('<li>').length - 1 < count) { console.error(`FAIL: ${file} no longer gives "${first}..." as a ${tag} of ${count}`); failed = true; }
}
// A list marker is layout, not a word: the word count printed on the page does not include it.
for (const [source, file] of [
  ['content/insights/2026-06-whitening-veneers-bonding.md', LISTS[0][0]],
  ['content/white-papers/2026-q1-modern-smile-confidence-guide.md', LISTS[1][0]],
]) {
  const body = fs.readFileSync(path.join(root, source), 'utf8').match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/)[1];
  const words = body.split(/\s+/).filter(w => w && !/^(-|\d+\.)$/.test(w)).length;
  const full = path.join(root, file);
  if (!fs.existsSync(full) || !fs.readFileSync(full, 'utf8').includes(`<strong>${words} words</strong>`)) { console.error(`FAIL: ${file} does not print ${words} words`); failed = true; }
}
if (failed) process.exit(1);
console.log(`PASS: ${LISTS.length} passages are lists`);
