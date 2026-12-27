const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const today = new Date(process.env.BUILD_DATE || new Date().toISOString().slice(0, 10));

function rm(p) { if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true }); }
function mkdir(p) { fs.mkdirSync(p, { recursive: true }); }
function copy(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) { mkdir(dst); for (const f of fs.readdirSync(src)) copy(path.join(src, f), path.join(dst, f)); }
  else { mkdir(path.dirname(dst)); fs.copyFileSync(src, dst); }
}
function readJson(rel) { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); }
function parseMd(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const m = txt.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('Invalid frontmatter ' + file);
  const meta = JSON.parse(m[1]);
  const body = m[2];
  return { meta, body, wordCount: body.replace(/^\s*(-|\d+\.) +/gm, '').replace(/^\|[-:| ]+\|$/gm, '').replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean).length, file };
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c])); }
function mdToHtml(md) {
  let html = ''; let paras = []; let list = null; let items = []; let rows = [];
  function flush() { if (paras.length) { html += `<p>${paras.join(' ')}</p>\n`; paras = []; } }
  // Steps and compared options are lists (Search Readiness d2). Blank lines do not end a list.
  function endList() { if (list) { html += `<${list}>${items.map(i => `<li>${i}</li>`).join('')}</${list}>\n`; list = null; items = []; } }
  // A comparison is a table (Search Readiness d2): a header row, a rule row, then one row per option.
  function endTable() {
    if (!rows.length) return;
    const cells = (row, tag) => row.slice(1, -1).split('|').map(c => `<${tag}>${esc(c.trim())}</${tag}>`).join('');
    const [head, , ...body] = rows;
    html += `<div class="table-scroll"><table><thead><tr>${cells(head, 'th')}</tr></thead><tbody>${body.map(r => `<tr>${cells(r, 'td')}</tr>`).join('')}</tbody></table></div>\n`;
    rows = [];
  }
  for (const line of md.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith('|') && t.endsWith('|')) { flush(); endList(); rows.push(t); continue; }
    endTable();
    if (!t) { flush(); continue; }
    const item = t.match(/^(-|\d+\.) +(.*)$/);
    if (item) { flush(); const tag = item[1] === '-' ? 'ul' : 'ol'; if (list !== tag) endList(); list = tag; items.push(esc(item[2])); continue; }
    if (t.startsWith('## ')) { flush(); endList(); html += `<h2>${esc(t.slice(3))}</h2>\n`; }
    else if (t.startsWith('# ')) { flush(); endList(); html += `<h1>${esc(t.slice(2))}</h1>\n`; }
    else { endList(); paras.push(esc(t)); }
  }
  flush(); endList(); endTable(); return html;
}
function isDue(dateString) {
  const d = new Date(dateString);
  return !Number.isNaN(d.valueOf()) && d <= today;
}
function isPublic(item) {
  return item.meta.status === 'published' || (item.meta.status === 'approved' && isDue(item.meta.scheduledAt));
}
function img(name, alt, cls = '', opts = {}) {
  const stem = `/assets/portraits/optimized/${name}`;
  const loading = opts.loading || 'lazy';
  const fetchpriority = opts.fetchpriority ? ` fetchpriority="${opts.fetchpriority}"` : '';
  const sizes = opts.sizes || '(max-width: 640px) 92vw, (max-width: 980px) 78vw, 48vw';
  return `<picture><source type="image/webp" srcset="${stem}-700.webp 700w, ${stem}-1000.webp 1000w, ${stem}-1200.webp 1200w, ${stem}-1600.webp 1600w" sizes="${sizes}"><img class="${esc(cls)}" src="${stem}-1000.webp" alt="${esc(alt)}" width="1122" height="1402" loading="${loading}" decoding="async"${fetchpriority}></picture>`;
}
function supportImage(src, alt, cls = '', opts = {}) {
  const loading = opts.loading || 'lazy';
  return `<img class="${esc(cls)}" src="${esc(src)}" alt="${esc(alt)}" width="1400" height="1050" loading="${loading}" decoding="async">`;
}
const siteConfig = readJson('data/system/site_config.json');
const booking = readJson('data/system/booking_links.json');
const SITE_URL = siteConfig.siteUrl.replace(/\/$/, '');
const pageMeta = readJson('data/seo/page_meta.json');
const entity = readJson('entity.json');
// ── Who put their name to this page (Search Readiness c6) ───────────────────────────────────────
// Every content page used to carry no named author or reviewer, so the Monday quality sample read
// /smile-philosophy/ as a page nobody had signed (3 Nov 2026 brief so-cynthiabrowndds.com-quality).
// The name, credential and About link are NEVER typed here: they are entity.json's author block,
// the same one scripts/post_build_aeo_geo.js publishes as the page's author node, and
// the central search audit (Boss OS) flags a page where the two disagree.
// No date: a "last reviewed" line would be a freshness claim this build cannot prove.
const AUTHOR = entity.author;
if (!AUTHOR || !AUTHOR.name) { console.error('NAMED STOP [ENTITY_AUTHOR_MISSING] entity.json has no author.name; no page could carry a named reviewer'); process.exit(1); }
if (!AUTHOR.url) { console.error('NAMED STOP [ENTITY_AUTHOR_URL_MISSING] entity.json author has no url; the byline would name a reviewer with no page to stand behind'); process.exit(1); }
const AUTHOR_PATH = AUTHOR.url.replace(SITE_URL, '') || '/about/';
function byline() {
  return `<p class="page-byline">Reviewed by <a rel="author" href="${esc(AUTHOR_PATH)}">${esc(AUTHOR.name)}</a>${AUTHOR.jobTitle ? ` · ${esc(AUTHOR.jobTitle)}` : ''}</p>`;
}

// The <title> and description for a page the build writes itself (Search Readiness b1/b2).
// A route missing from data/seo/page_meta.json is a NAMED STOP, never a silently short title.
function meta(route) {
  const m = pageMeta[route];
  if (!m || !m.title || !m.description) { console.error(`NAMED STOP [PAGE_META_MISSING] data/seo/page_meta.json has no title+description for route ${route}`); process.exit(1); }
  return m;
}

function layout(title, desc, body, extra = '', opts = {}) {
  const canonical = opts.canonical || SITE_URL;
  const robots = opts.noindex ? '<meta name="robots" content="noindex, nofollow, noarchive">' : '';
  const preloadHero = opts.preloadHero ? `<link rel="preload" as="image" href="/assets/portraits/optimized/cynthia-brown-dds-dental-coat-portrait-1000.webp" imagesrcset="/assets/portraits/optimized/cynthia-brown-dds-dental-coat-portrait-700.webp 700w, /assets/portraits/optimized/cynthia-brown-dds-dental-coat-portrait-1000.webp 1000w, /assets/portraits/optimized/cynthia-brown-dds-dental-coat-portrait-1200.webp 1200w" imagesizes="(max-width: 640px) 92vw, (max-width: 980px) 78vw, 48vw">` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canonical}">${robots}<meta name="theme-color" content="#143d2c"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canonical}"><meta property="og:site_name" content="${esc(siteConfig.brandName)}"><meta property="og:image" content="${SITE_URL}${esc(siteConfig.defaultOgImage)}"><meta property="og:image:width" content="${siteConfig.defaultOgImageSize.width}"><meta property="og:image:height" content="${siteConfig.defaultOgImageSize.height}"><meta property="og:image:alt" content="${esc(siteConfig.brandName)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${SITE_URL}${esc(siteConfig.defaultOgImage)}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Allura&family=Cormorant+Garamond:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">${preloadHero}<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/icon-192.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest"><link rel="stylesheet" href="/assets/css/styles.css"></head><body>${nav()}${body}${footer()}<script src="/assets/js/site.js" defer></script>${extra}</body></html>`;
}
function nav() {
  return `<header class="nav"><div class="container nav-inner"><a class="brand" href="/">Dr. Cynthia Brown, DDS</a><button class="menu-toggle" type="button" aria-controls="primaryNav" aria-expanded="false" aria-label="Open navigation menu">Menu</button><nav class="nav-links" id="primaryNav"><a href="/about/">About</a><a href="/services/">Services</a><a href="/locations/">Locations</a><a href="/resources/">Resources</a><a href="/book/" class="btn">Book a Visit</a></nav></div></header>`;
}
function footer() {
  return `<footer class="footer"><div class="container footer-grid expanded-footer"><div><h3>Dr. Cynthia Brown, DDS</h3><p>Personal professional website for Dr. Cynthia Brown, DDS. Dr. Brown sees patients through her current Olive Branch and Southaven practice locations.</p><p class="fine-print">This site is educational only and does not provide dental or medical advice. Appointment scheduling, insurance, pricing, treatment availability, and office operations are handled through the linked booking pages. Do not submit private health information through this website.</p></div><div><h4>Locations</h4><p><strong>Olive Branch</strong><br>8179 McGregor Crossing<br>Olive Branch, MS 38654<br><a href="${esc(booking.defaultBookingUrl)}">Book / scheduling page</a></p><p><strong>Southaven</strong><br>50 Goodman Road West, STE 2<br>Southaven, MS 38671<br><a href="${esc(booking.defaultBookingUrl)}">Book / scheduling page</a></p></div><div><h4>Hours</h4><p><strong>Olive Branch</strong><br>Mon–Wed: 7:30 AM–5:30 PM<br>Thu: 9:00 AM–7:00 PM<br>Fri: 8:00 AM–1:00 PM<br>Sat–Sun: Closed</p><p><strong>Southaven</strong><br>Hours can vary by appointment availability. Use the linked scheduling page for current times before visiting.</p></div><div><h4>Explore</h4><p><a href="/about/">About</a><br><a href="/services/">Services</a><br><a href="/locations/">Locations</a><br><a href="/resources/">Resources</a><br><a href="/book/">Book</a></p><h4>Legal</h4><p><a href="/privacy/">Privacy</a><br><a href="/disclaimer/">Disclaimer</a></p></div></div></footer>`;
}
function writePage(route, html) { const dir = path.join(dist, route); mkdir(dir); fs.writeFileSync(path.join(dir, 'index.html'), html); }
function hero() {
  return `<section class="hero"><div class="container hero-grid"><div><div class="eyebrow">Olive Branch + Southaven, Mississippi</div><h1 class="word-reveal"><span>Dr.</span> <span>Cynthia</span> <span>Brown,</span> <span>DDS</span></h1><p class="lede">A Memphis native and dentist serving patients through her Olive Branch and Southaven, Mississippi practice locations.</p><div class="script">confidence, carefully considered</div><div class="hero-actions"><a class="btn" href="/book/">Book a Visit</a><a class="btn secondary" href="/locations/">Choose a Location</a><a class="btn secondary" href="/about/">Meet Dr. Brown</a></div>${byline()}</div><div class="portrait-frame hero-portrait full-portrait">${img('cynthia-brown-dds-dental-coat-portrait','Professional portrait of Dr. Cynthia Brown, DDS in a dental coat','', {loading:'eager', fetchpriority:'high'})}</div></div></section>`;
}
function cards() {
  return `<section class="section"><div class="container"><h2 class="section-title">Dental care should feel clear before it feels complicated.</h2><p class="section-copy">This site gives patients a calm place to learn about Dr. Brown’s approach, choose a location, and read practical dental education without pressure, jargon, or shame.</p><div class="grid three"><div class="card"><h3>Clarity</h3><p>Plain-language guidance for patients who want to understand their options before making decisions.</p></div><div class="card"><h3>Confidence</h3><p>A smile-forward point of view that respects health, function, beauty, and real life.</p></div><div class="card"><h3>Care</h3><p>A polished, patient-first experience rooted in respect, warmth, and thoughtful communication.</p></div></div></div></section>`;
}
function manifestoBand() {
  return `<section class="quote-band"><div class="container"><div class="script">doctor with taste</div><p>Polished dental education for patients who want confidence, clarity, and care that respects the whole person.</p></div></section>`;
}
function portraitBand() {
  return `<section class="section alt meet-section"><div class="container split"><div class="editorial-img office-img">${supportImage('/assets/brand/dr-brown-office-coat-photo.webp','Photorealistic modern dental office with a coat embroidered Dr. Brown, DDS')}</div><div><div class="eyebrow">Meet Dr. Brown</div><h2 class="section-title">Warmth, precision, and a dentist’s eye for confidence.</h2><p class="section-copy">Dr. Cynthia Brown brings a polished, patient-centered presence to dentistry. Her approach is grounded in clear communication, respect for the person in the chair, and the belief that a confident smile begins with understanding what is healthy, realistic, and right for the individual patient.</p><p class="section-copy">A Memphis native, Dr. Brown attended St. Mary’s School in Memphis before continuing her education at Spelman College and Meharry Medical College School of Dentistry. That path shaped a professional style that values excellence, service, discipline, and care that feels personal rather than rushed.</p><p class="section-copy">Today, she sees patients through her Olive Branch and Southaven, Mississippi practice locations. Whether someone is returning to dental care after time away, asking cosmetic questions, or simply maintaining oral health, her goal is to make the experience feel clear, thoughtful, and grounded in trust.</p><a class="btn secondary" href="/about/">Read Dr. Brown’s Bio</a></div></div></section>`;
}
function locationsBlock() {
  return `<section class="section"><div class="container"><h2 class="section-title">Choose a location.</h2><div class="grid two"><div class="card"><span class="tag">Olive Branch</span><h3>Olive Branch, Mississippi</h3><p>Continue to the current approved external scheduling page for appointment options.</p><a class="btn" href="${esc(booking.locations[0].bookingUrl)}">View Olive Branch Booking</a></div><div class="card"><span class="tag">Southaven</span><h3>Southaven, Mississippi</h3><p>Continue to the current approved external scheduling page for appointment options.</p><a class="btn" href="${esc(booking.locations[1].bookingUrl)}">View Southaven Booking</a></div></div></div></section>`;
}
function dateLine(item) {
  const d = String(item.meta.scheduledAt).slice(0, 10);
  const shown = new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return `<p><time datetime="${esc(d)}">${esc(shown)}</time></p>`;
}
function resourceCard(item, preview = false) {
  const isWhite = item.meta.type === 'quarterly_white_paper';
  const type = isWhite ? 'Quarterly white paper' : 'Monthly insight';
  const href = preview ? `/previews/resources/${isWhite ? 'white-papers' : 'insights'}/${item.meta.slug}/` : `/resources/${isWhite ? 'white-papers' : 'insights'}/${item.meta.slug}/`;
  return `<article class="card resource-card"><span class="tag">${type}</span><h3>${esc(item.meta.title)}</h3><p>${esc(item.meta.summary || 'Educational resource.')}</p>${preview ? `<p><strong>${item.wordCount} words</strong> · ${esc(item.meta.scheduledAt)}</p><p><strong>Status:</strong> ${esc(item.meta.status)}</p>` : dateLine(item)}<p style="margin-top:auto"><a class="btn secondary" href="${href}">${preview ? 'Preview' : 'Read'}</a></p></article>`;
}
function resourcesPreview(items) {
  const visible = items.filter(isPublic);
  const cards = visible.length ? visible.slice(0, 3).map(item => resourceCard(item)).join('') : `<div class="card"><h3>Resources coming soon</h3><p>Monthly insights and quarterly guides are in review. Approved resources will appear here after review and date gating.</p><a class="btn secondary" href="/resources/">Visit Resources</a></div>`;
  return `<section class="section alt"><div class="container"><div class="eyebrow">Resources</div><h2 class="section-title">Monthly insights and quarterly guides.</h2><p class="section-copy">Fresh, useful dental education for patients who want confidence without internet chaos.</p><div class="resource-grid">${cards}</div><p style="margin-top:28px"><a class="btn secondary" href="/resources/">View Resources</a></p></div></section>`;
}
function pageHero(title, copy, opts = {}) { return `<section class="page-hero section"><div class="container"><div class="eyebrow">Dr. Cynthia Brown, DDS</div><h1>${esc(title)}</h1><p>${esc(copy)}</p>${opts.byline === false ? '' : byline()}</div></section>`; }
function articlePage(item, isPreview = false) {
  const isWhite = item.meta.type === 'quarterly_white_paper';
  const statusNote = isPreview ? `<p class="disclaimer"><strong>Preview status:</strong> ${esc(item.meta.status)}. This draft is for review only and is not linked from the public resources archive until approved and date-gated.</p>` : '';
  const quick = item.meta.quickAnswer ? `<section class="quick-answer"><h2>What is the quick answer?</h2><p>${esc(item.meta.quickAnswer)}</p></section>` : '';
  const takeaway = item.meta.usefulTakeaway ? `<aside class="useful-takeaway"><strong>Useful takeaway:</strong> ${esc(item.meta.usefulTakeaway)}</aside>` : '';
  const faqs = Array.isArray(item.meta.faqs) && item.meta.faqs.length ? `<section class="faq-block"><h2>What do patients often ask?</h2>${item.meta.faqs.map(f => `<details><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')}</section>` : '';
  // Internal notes belong on the noindex review page only (23 Dec 2026).
  const trace = isPreview && item.meta.queryClusterId ? `<p class="source-note"><strong>Query cluster:</strong> ${esc(item.meta.queryClusterId)}</p>` : '';
  const dated = isPreview ? `<p><strong>Scheduled:</strong> ${esc(item.meta.scheduledAt)} · <strong>${item.wordCount} words</strong></p>` : dateLine(item);
  // The quick-answer box holds the body's own "Quick answer" section, so the body does not repeat it.
  const body = quick ? item.body.replace(/^## Quick answer\n[\s\S]*?(?=^## )/m, '') : item.body;
  if (!item.meta.seoTitle || !item.meta.seoDescription) { console.error(`NAMED STOP [RESOURCE_SEO_MISSING] ${item.file} has no seoTitle/seoDescription (Search Readiness b1/b2)`); process.exit(1); }
  return layout(`${item.meta.seoTitle.split(" | ")[0]} | ${entity.name}`, item.meta.seoDescription, `<main class="article"><div class="container article-inner"><span class="tag">${isWhite ? 'Quarterly white paper' : 'Monthly insight'}</span><h1>${esc(item.meta.title)}</h1>${byline()}${dated}${statusNote}${quick}${takeaway}${trace}${mdToHtml(body)}${faqs}</div></main>`, '', { noindex: isPreview });
}

rm(dist); mkdir(dist);
copy(path.join(root, 'assets'), path.join(dist, 'assets'));
copy(path.join(root, '_headers'), path.join(dist, '_headers'));
copy(path.join(root, '_redirects'), path.join(dist, '_redirects'));

const insights = fs.readdirSync(path.join(root, 'content/insights')).filter(f => f.endsWith('.md')).map(f => parseMd(path.join(root, 'content/insights', f)));
const whites = fs.readdirSync(path.join(root, 'content/white-papers')).filter(f => f.endsWith('.md')).map(f => parseMd(path.join(root, 'content/white-papers', f)));
const all = [...insights, ...whites].sort((a, b) => a.meta.scheduledAt.localeCompare(b.meta.scheduledAt));
const publicItems = all.filter(isPublic);

writePage('', layout(meta('/').title, meta('/').description, hero() + cards() + manifestoBand() + portraitBand() + locationsBlock() + resourcesPreview(all), '', { preloadHero: true }));
writePage('about', layout(meta('about').title, meta('about').description, pageHero('About Dr. Brown', 'A Memphis native, Spelman graduate, Meharry-trained dentist, and practice owner with locations in Olive Branch and Southaven.') + `<section class="section about-bio"><div class="container split"><div><div class="eyebrow">Biography</div><h2 class="section-title">A professional path shaped by excellence, service, and care that feels personal.</h2><p class="section-copy">Dr. Cynthia Brown is a dentist and practice owner known for combining warmth, precision, and a deeply patient-centered approach to care. A Memphis native, she began her educational journey at St. Mary’s School in Memphis, where she developed the discipline, curiosity, and academic foundation that would help shape her future path.</p><p class="section-copy">She went on to attend Spelman College, graduating with the Class of 2003, and later earned her Doctor of Dental Surgery degree from Meharry Medical College School of Dentistry, Class of 2014. Her education reflects a throughline of excellence, leadership, service, and commitment to communities that deserve thoughtful, high-quality care.</p><p class="section-copy">Over the course of her professional career, Dr. Brown has built a reputation for clear communication, strong clinical judgment, and an eye for the relationship between oral health and smile confidence. She believes patients deserve to understand their options, feel respected in the chair, and leave with more confidence than when they arrived.</p><p class="section-copy">Today, Dr. Brown sees patients through her Olive Branch and Southaven, Mississippi practice locations. Her work reflects a balance of professionalism, compassion, and aesthetic sensibility — especially for patients who are returning to care after time away, considering cosmetic improvements, or looking for ongoing dental care that feels warm and polished.</p><div class="script">care with clarity</div></div><div class="editorial-img full-portrait">${img('cynthia-brown-dds-blush-professional-portrait','Professional blush portrait of Dr. Cynthia Brown')}</div></div></section><section class="section alt"><div class="container"><h2 class="section-title">What patients can expect.</h2><div class="grid three"><div class="card"><h3>Respect</h3><p>A dental visit should not feel embarrassing, rushed, or confusing. Dr. Brown’s public-facing philosophy centers dignity, clarity, and a no-shame return to care.</p></div><div class="card"><h3>Judgment</h3><p>Cosmetic questions, urgent concerns, and routine maintenance all deserve thoughtful clinical evaluation before any treatment decision is made.</p></div><div class="card"><h3>Confidence</h3><p>Smile confidence works best when beauty, comfort, function, and health are considered together — not treated as separate conversations.</p></div></div></div></section>`));
writePage('locations', layout(meta('locations').title, meta('locations').description, pageHero('Locations', 'Choose Olive Branch or Southaven and continue to the current scheduling page for appointment options.') + locationsBlock()));
// ── /services/ (Search Readiness q1) ─────────────────────────────────────────────────────────────
// Each card says what that care covers and one question to bring to the exam, from
// data/system/services.json. It used to print one sentence on all six cards, which the Monday
// quality sample read as template filler (25 Nov 2026 brief so-cynthiabrowndds.com-quality).
// The exam boundary is stated once, above the cards, not repeated in every slot.
const services = readJson('data/system/services.json').services;
for (const key of ['summary', 'ask']) {
  const seen = new Map();
  for (const s of services) {
    if (!s || !s.name || !s[key]) { console.error(`NAMED STOP [SERVICE_COPY_MISSING] data/system/services.json service ${JSON.stringify(s && s.name)} has no ${key}`); process.exit(1); }
    if (seen.has(s[key])) { console.error(`NAMED STOP [SERVICE_COPY_REPEATED] data/system/services.json "${seen.get(s[key])}" and "${s.name}" share one ${key}; every card must say something only it can say`); process.exit(1); }
    seen.set(s[key], s.name);
  }
}
writePage('services', layout(meta('services').title, meta('services').description, pageHero('Services', 'A clear overview of common dental care conversations: prevention, restoration, cosmetics, emergencies, dentures, implants, and whitening.') + `<section class="section"><div class="container"><p class="disclaimer">Treatment recommendations require an in-person exam and clinical judgment by a licensed dental professional. This page is educational only.</p><div class="grid three">${services.map(s => `<div class="card"><h3>${esc(s.name)}</h3><p>${esc(s.summary)}</p><p class="service-ask"><strong>Ask at your visit:</strong> ${esc(s.ask)}</p></div>`).join('')}</div></div></section>`));
writePage('smile-philosophy', layout(meta('smile-philosophy').title, meta('smile-philosophy').description, pageHero('Smile Philosophy', 'A confident smile is not only about appearance. It is about health, clarity, comfort, and feeling informed.') + `<section class="section"><div class="container split"><div class="editorial-img">${img('cynthia-brown-dds-navy-lifestyle-portrait','Lifestyle professional portrait of Dr. Cynthia Brown')}</div><div><h2 class="section-title">The internet is loud. Your care should be clear.</h2><p class="section-copy">This philosophy keeps the focus on informed decisions, realistic expectations, and the health underneath every smile goal.</p><div class="script">informed confidence</div></div></div></section>`));
writePage('book', layout(meta('book').title, meta('book').description, pageHero('Book a Visit', 'Choose a location and continue to the approved external booking page.') + locationsBlock() + `<section class="section"><div class="container"><p class="disclaimer">Appointments, insurance, pricing, and treatment availability are handled through the linked practice booking pages. Do not submit private health information through this website. Dental pain, swelling, trauma, fever, or signs of infection may require urgent evaluation. Use the linked scheduling page or contact the office directly for urgent concerns.</p></div></section>`));
writePage('privacy', layout(meta('privacy').title, meta('privacy').description, pageHero('Privacy', 'This static website does not collect patient health information.', { byline: false }) + `<section class="section"><div class="container"><p class="section-copy">This site does not provide patient intake, diagnosis, treatment planning, or emergency response. It may use standard static hosting logs provided by the hosting platform. Do not send private health information through this site.</p></div></section>`));
writePage('disclaimer', layout(meta('disclaimer').title, meta('disclaimer').description, pageHero('Disclaimer', 'Educational information only.', { byline: false }) + `<section class="section"><div class="container"><p class="disclaimer">This website is for general educational purposes only and is not dental or medical advice. It does not diagnose conditions, recommend a specific treatment, or replace an examination by a licensed dental professional. If you have pain, swelling, trauma, infection symptoms, or urgent concerns, contact a dental professional or seek appropriate care.</p></div></section>`));
writePage('resources', layout(meta('resources').title, meta('resources').description, pageHero('Resources', 'Insights, guides, and white papers for confident, informed dental care.') + `<section class="section featured-resource"><div class="container split"><div><div class="eyebrow">Featured resource</div><h2 class="section-title">The Smile Confidence Starter Guide</h2><p class="section-copy">Start here before reading deeper monthly insights or quarterly white papers. This resource hub is designed to help patients think clearly about prevention, cosmetic questions, dental anxiety, urgent symptoms, and what to ask before an appointment.</p><a class="btn secondary" href="/smile-philosophy/">Explore the Smile Philosophy</a></div></div></section><section class="section alt"><div class="container"><div class="resource-type-grid"><a class="card resource-type-card" href="#monthly-insights"><span class="tag">Insights</span><h3>Short monthly insights</h3><p>Practical, patient-friendly reflections on dental anxiety, smile confidence, whitening questions, social media trends, and oral-health routines.</p></a><a class="card resource-type-card" href="#white-papers"><span class="tag">White Papers</span><h3>Quarterly deep dives</h3><p>Long-form guides for bigger questions around cosmetic decision-making, returning to care, social media pressure, and year-end planning.</p></a><a class="card resource-type-card" href="/smile-philosophy/"><span class="tag">Philosophy</span><h3>Smile confidence</h3><p>A more personal look at how Dr. Brown thinks about confidence, clarity, and care that respects the whole patient.</p></a><a class="card resource-type-card" href="/questions/"><span class="tag">Questions</span><h3>Patient questions</h3><p>Short, plain-language answers to everyday dental questions, from bleeding gums to whitening options.</p></a><a class="card resource-type-card" href="/book/"><span class="tag">Next step</span><h3>Choose a location</h3><p>When you are ready to schedule, choose Olive Branch or Southaven and continue to the current booking page.</p></a></div></div></section><section class="section" id="monthly-insights"><div class="container"><div class="eyebrow">Now reading</div><h2 class="section-title">Currently published resources</h2><p class="section-copy">Start with the resources below as they are released. New monthly insights and quarterly white papers will appear here after review.</p><h3 class="resource-subhead">Monthly insights</h3>${publicItems.filter(i => i.meta.type === 'monthly_insight').length ? `<div class="resource-grid">${publicItems.filter(i => i.meta.type === 'monthly_insight').map(i => resourceCard(i)).join('')}</div>` : `<p class="section-copy">Monthly insights are currently in review. Approved, date-gated resources will appear here.</p>`}<h3 class="resource-subhead" id="white-papers">Quarterly white papers</h3>${publicItems.filter(i => i.meta.type === 'quarterly_white_paper').length ? `<div class="resource-grid">${publicItems.filter(i => i.meta.type === 'quarterly_white_paper').map(i => resourceCard(i)).join('')}</div>` : `<p class="section-copy">Quarterly white papers are currently in review. Approved, date-gated resources will appear here.</p>`}</div></section>`));

for (const item of all) {
  const isWhite = item.meta.type === 'quarterly_white_paper';
  const folder = isWhite ? 'white-papers' : 'insights';
  writePage(`previews/resources/${folder}/${item.meta.slug}`, articlePage(item, true));
  if (isPublic(item)) writePage(`resources/${folder}/${item.meta.slug}`, articlePage(item, false));
}

const manifest = { generatedAt: new Date().toISOString(), adminSecurityNotice: siteConfig.adminSecurityNotice, items: all.map(item => {
  const isWhite = item.meta.type === 'quarterly_white_paper'; const folder = isWhite ? 'white-papers' : 'insights';
  return { id: item.meta.id, type: item.meta.type, title: item.meta.title, slug: item.meta.slug, status: item.meta.status, scheduledAt: item.meta.scheduledAt, wordCount: item.wordCount, minimumWords: item.meta.minimumWords, validationPassed: item.wordCount >= item.meta.minimumWords, publicPath: isPublic(item) ? `/resources/${folder}/${item.meta.slug}/` : null, previewPath: `/previews/resources/${folder}/${item.meta.slug}/`, githubEditUrl: `${siteConfig.githubEditBase}content/${folder}/${path.basename(item.file)}`, sourceBasis: item.meta.sourceBasis || [], sources: item.meta.sources || [], disclaimerRequired: !!item.meta.disclaimerRequired };
}) };
mkdir(path.join(root, 'data/admin')); fs.writeFileSync(path.join(root, 'data/admin/content_manifest.json'), JSON.stringify(manifest, null, 2));
mkdir(path.join(dist, 'data/admin')); fs.writeFileSync(path.join(dist, 'data/admin/content_manifest.json'), JSON.stringify(manifest, null, 2));

const admin = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Admin | Dr. Cynthia Brown DDS</title><meta name="robots" content="noindex, nofollow, noarchive"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Allura&family=Cormorant+Garamond:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/assets/css/styles.css"></head><body class="admin-shell"><main id="adminPanel" class="admin-panel"><h1 class="section-title">Resource Approval Dashboard</h1><p class="section-copy">Preview upcoming monthly insights and quarterly white papers. Use GitHub edit links to revise wording or change status. This dashboard shows only what the site already serves publicly; never place patient data or secrets here.</p><div id="summary"></div><div id="queryIntelligence"></div><div class="admin-tools"><label>Status filter <select id="statusFilter"><option value="all">All</option><option value="ready_for_approval">Ready for approval</option><option value="approved">Approved</option><option value="published">Published</option><option value="needs_revision">Needs revision</option></select></label></div><table><thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Scheduled</th><th>Words</th><th>Validation</th><th>Preview</th><th>GitHub</th></tr></thead><tbody id="contentRows"></tbody></table><section class="card editorial-checklist"><h2>Approval checklist</h2><ul><li>Clinically safe and educational only.</li><li>Sounds like Dr. Brown.</li><li>No unsupported treatment claims, cost promises, or guarantees.</li><li>Culturally relevant without being reductive.</li><li>Useful enough for a real patient to read.</li></ul></section></main><script src="/assets/js/admin.js" defer></script></body></html>`;
writePage('admin', admin);

// Patient-question pages published by the shared search engine (seq23/search-loop) live in
// questions/<slug>/index.html as finished HTML. They are copied, listed on the
// /questions/ hub (linked from /resources/ and every question page footer) and in the sitemap.
// The one thing added on the way through is the reviewer byline (Search Readiness c6): the shared
// engine names her in the page's Article schema but prints no byline a reader can see, so the
// published page gets the same line every other page carries, built from entity.json. Added only
// when the page does not already carry a rel="author" of its own, so a later engine change wins.
const questionPages = [];
const questionsDir = path.join(root, 'questions');
if (fs.existsSync(questionsDir)) {
  for (const slug of fs.readdirSync(questionsDir).sort()) {
    const file = path.join(questionsDir, slug, 'index.html');
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, 'utf8');
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || slug.replace(/-/g, ' ');
    copy(path.join(questionsDir, slug), path.join(dist, 'questions', slug));
    if (!/rel=["']author["']/i.test(html)) {
      const dates = html.match(/<p class="page-dates">[\s\S]*?<\/p>/i);
      const withByline = dates
        ? html.replace(dates[0], `${dates[0]}${byline()}`)
        : html.replace(/<\/h1>/i, `</h1>${byline()}`);
      if (withByline === html) { console.error(`NAMED STOP [QUESTION_BYLINE_NOT_PLACED] /questions/${slug}/ has neither a page-dates line nor an H1 to put the reviewer byline after`); process.exit(1); }
      fs.writeFileSync(path.join(dist, 'questions', slug, 'index.html'), withByline);
    }
    questionPages.push({ route: `/questions/${slug}/`, h1: h1.replace(/<[^>]+>/g, '').trim() });
  }
}
writePage('questions', layout(meta('questions').title, meta('questions').description, pageHero('Patient questions', 'Plain-language answers to everyday dental questions. Educational only; treatment decisions need an exam by a licensed dental professional.') + `<section class="section"><div class="container">${questionPages.length ? `<ul class="question-list">${questionPages.map(q => `<li><a href="${q.route}">${q.h1}</a></li>`).join('')}</ul>` : `<p class="section-copy">New patient questions are added here as they are published.</p>`}<p style="margin-top:28px"><a class="btn" href="/book/">Book a visit in Olive Branch or Southaven</a></p></div></section>`, '', { canonical: `${SITE_URL}/questions/` }));

const urls = ['/', '/about/', '/locations/', '/services/', '/smile-philosophy/', '/resources/', '/questions/', '/book/', '/privacy/', '/disclaimer/', ...publicItems.map(item => `/resources/${item.meta.type === 'quarterly_white_paper' ? 'white-papers' : 'insights'}/${item.meta.slug}/`), ...questionPages.map(q => q.route)];
fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${SITE_URL}${u}</loc></url>`).join('')}</urlset>`);
// ── Root files every browser and crawler asks for by a fixed path ────────────────────────────
// Cloudflare Pages serves index.html with a 200 for ANY unmatched path when a project has no
// 404.html. That soft-404 made /favicon.ico, /apple-touch-icon.png, /site.webmanifest and every
// typo'd URL answer 200 with the homepage (Search Readiness a9, 3 Nov 2026). A real 404.html makes
// Pages answer 404, and the icons below are real files at the paths browsers actually request.
fs.copyFileSync(path.join(root, 'assets/icons/favicon.ico'), path.join(dist, 'favicon.ico'));
fs.copyFileSync(path.join(root, 'assets/icons/apple-touch-icon.png'), path.join(dist, 'apple-touch-icon.png'));
fs.writeFileSync(path.join(dist, 'site.webmanifest'), JSON.stringify({
  name: siteConfig.brandName,
  short_name: 'Dr. Brown, DDS',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#fbf6ee',
  theme_color: '#143d2c',
  icons: [
    { src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
  ]
}, null, 2));
fs.writeFileSync(path.join(dist, '404.html'), layout(
  meta('404').title, meta('404').description,
  pageHero('That page is not here', 'The link may be old or mistyped. Everything on this site is one step away below.', { byline: false }) +
  `<section class="section"><div class="container"><div class="grid three"><div class="card"><h3>Meet Dr. Brown</h3><p>Education, background, and what patients can expect in the chair.</p><p><a class="btn secondary" href="/about/">About</a></p></div><div class="card"><h3>Patient questions</h3><p>Plain-language answers to everyday dental questions, from bleeding gums to whitening.</p><p><a class="btn secondary" href="/questions/">Questions</a></p></div><div class="card"><h3>Book a visit</h3><p>Choose Olive Branch or Southaven and continue to the current scheduling page.</p><p><a class="btn" href="/book/">Book</a></p></div></div></div></section>`,
  '', { noindex: true, canonical: `${SITE_URL}/404.html` }
));

// robots.txt source of truth lives at seo/robots.txt (citation-first crawl policy).
copy(path.join(root, 'seo/robots.txt'), path.join(dist, 'robots.txt'));
// IndexNow key file(s): seo/<key>.txt served at the site root (key is public by design).
for (const f of fs.readdirSync(path.join(root, 'seo')).filter(f => /^[a-f0-9]{16,}\.txt$/.test(f))) copy(path.join(root, 'seo', f), path.join(dist, f));
console.log(`Built ${urls.length} public pages (${questionPages.length} patient questions), ${all.length} previews, plus admin dashboard.`);

require('./post_build_aeo_geo');
