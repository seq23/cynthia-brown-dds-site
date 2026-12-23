// Steps and compared options stay lists (Search Readiness d2): these passages were once one paragraph.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const LISTS = [
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ol', 'Start with the foundation.', 5],
  ['dist/questions/why-is-dental-anxiety-so-common/index.html', 'ul', 'Start by acknowledging your feelings', 4],
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ul', 'Myth one:', 5],
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ul', 'Instead of “Are my teeth bad?”', 3],
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ul', 'Bring your main concern in one sentence.', 4],
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ul', 'What do you see that is healthy?', 15],
  ['dist/resources/white-papers/modern-smile-confidence-guide/index.html', 'ul', 'Do I understand the reason for this recommendation?', 6],
  ['dist/questions/is-dental-anxiety-real/index.html', 'ol', 'We want to hear about your dental history', 3],
];
let failed = false;
const TABLE = 'dist/resources/insights/whitening-veneers-bonding/index.html';
const table = fs.existsSync(path.join(root, TABLE)) ? (fs.readFileSync(path.join(root, TABLE), 'utf8').match(/<table>[\s\S]*?<\/table>/) || [''])[0] : '';
for (const option of ['Whitening', 'Veneers', 'Bonding', 'Aligners']) {
  if (!table.includes(`<tr><td>${option}</td><td>`)) { console.error(`FAIL: ${TABLE} has no comparison table row for ${option}`); failed = true; }
}
for (const [file, tag, first, count] of LISTS) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) { console.error(`FAIL: ${file} is not built`); failed = true; continue; }
  const lists = fs.readFileSync(full, 'utf8').match(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, 'g')) || [];
  const hit = lists.find(l => l.includes(`<li>${first}`));
  if (!hit || hit.split('<li>').length - 1 < count) { console.error(`FAIL: ${file} no longer gives "${first}..." as a ${tag} of ${count}`); failed = true; }
}
// A list marker is layout, not a word: the word count printed on the page does not include it.
for (const [source, file] of [
  ['content/insights/2026-06-whitening-veneers-bonding.md', 'dist/previews/resources/insights/whitening-veneers-bonding/index.html'],
  ['content/white-papers/2026-q1-modern-smile-confidence-guide.md', 'dist/previews/resources/white-papers/modern-smile-confidence-guide/index.html'],
]) {
  const body = fs.readFileSync(path.join(root, source), 'utf8').match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/)[1];
  const words = body.replace(/^\|[-:| ]+\|$/gm, '').split(/\s+/).filter(w => w && !/^(-|\||\d+\.)$/.test(w)).length;
  const full = path.join(root, file);
  if (!fs.existsSync(full) || !fs.readFileSync(full, 'utf8').includes(`<strong>${words} words</strong>`)) { console.error(`FAIL: ${file} does not print ${words} words`); failed = true; }
}
if (failed) process.exit(1);
console.log(`PASS: ${LISTS.length} passages are lists and the comparison is a table`);
