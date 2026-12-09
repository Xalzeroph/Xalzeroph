const owner = 'Xalzeroph';
const repo = owner + '/' + owner;
const github = 'https://github.com/' + repo;
const profile = document.querySelector('#profile');
const languageSelect = document.querySelector('#language');
const themeButton = document.querySelector('#theme');
const revisions = new Map();
const locales = JSON.parse(document.querySelector('#profile-locales').textContent);
const byLocale = new Map(locales.map(locale => [locale.locale, locale]));
const byFile = new Map(locales.map(locale => [locale.file, locale.locale]));
const requested = new URLSearchParams(location.search).get('lang');
let lang = byLocale.has(requested) ? requested : locales[0].locale;
for (const locale of locales) {
  const option = document.createElement('option');
  option.value = locale.locale;
  option.textContent = locale.label;
  option.lang = locale.tag;
  option.dir = locale.direction;
  languageSelect.append(option);
}
let theme = 'auto';
try {
  theme = localStorage.getItem('profile-theme') || 'auto';
} catch {}
let generation = 0;
const themeQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme(root = profile) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  themeButton.textContent = byLocale.get(lang).hub[theme];
  const dark = theme === 'dark' || (theme === 'auto' && themeQuery.matches);
  root.querySelectorAll('source[data-profile-media]').forEach((s) => {
    const m = s.dataset.profileMedia;
    const active = m
      .replace(/\s*and\s*\(prefers-color-scheme:\s*dark\)/g, '')
      .replace(/\(prefers-color-scheme:\s*dark\)/g, 'all');
    s.media = m.includes('prefers-color-scheme') && !dark ? 'not all' : active;
  });
}
themeQuery.addEventListener('change', () => applyTheme());
themeButton.onclick = () => {
  theme = { auto: 'light', light: 'dark', dark: 'auto' }[theme];
  try {
    localStorage.setItem('profile-theme', theme);
  } catch {}
  applyTheme();
};
function localize(next) {
  lang = next;
  const url = new URL(location.href);
  url.searchParams.set('lang', lang);
  history.replaceState(null, '', url);
  render();
}
languageSelect.onchange = () => localize(languageSelect.value);
async function fetchText(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error('HTTP ' + r.status);
  return r.text();
}
const sourceRevision = fetchText('./revision.txt').then((s) => s.trim());
async function getSource(language) {
  if (!revisions.has(language))
    revisions.set(
      language,
      Promise.all([fetchText('./profile.' + language + '.html'), sourceRevision]).then(
        ([html, rev]) => ({ html, rev, live: true }),
      ),
    );
  return revisions.get(language);
}
function renderSource(html, rev) {
  // A template is inert until attached: set media, loading and priority first.
  const template = document.createElement('template');
  template.innerHTML = html;
  const doc = template.content;
  doc.querySelectorAll('script,iframe,object,embed,form,link,style').forEach((x) => x.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const at of [...el.attributes]) if (at.name.startsWith('on')) el.removeAttribute(at.name);
    for (const at of ['src', 'srcset', 'href']) {
      const val = el.getAttribute(at);
      if (!val) continue;
      if (/^javascript:/i.test(val)) {
        el.removeAttribute(at);
        continue;
      }
      if (!val.startsWith('./')) continue;
      const path = val.slice(2);
      if (at === 'href' && byFile.has(path)) {
        const language = byFile.get(path);
        el.href = '?lang=' + encodeURIComponent(language);
        el.addEventListener('click', (e) => {
          e.preventDefault();
          localize(language);
        });
      } else
        el.setAttribute(at, at === 'href' ? github + '/blob/' + rev + '/' + path : './' + path);
    }
    if (el.matches("a[href^='http']")) {
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
    }
    if (el.matches('source[media]')) el.dataset.profileMedia = el.media;
  }
  [...doc.querySelectorAll('img')].forEach((img, i) => {
    img.loading ||= i === 0 ? 'eager' : 'lazy';
    if (i === 0) img.fetchPriority = 'high';
    img.decoding = 'async';
  });
  applyTheme(doc);
  profile.replaceChildren(doc);
  for (const a of profile.querySelectorAll('a[name]')) if (!a.id) a.id = a.name;
}
function create(tag, txt, cls) {
  const el = document.createElement(tag);
  if (txt !== undefined) el.textContent = txt;
  if (cls) el.className = cls;
  return el;
}
async function render() {
  const token = ++generation;
  const locale = byLocale.get(lang);
  document.documentElement.lang = locale.tag;
  document.documentElement.dir = locale.direction;
  languageSelect.value = lang;
  languageSelect.setAttribute('aria-label', locale.hub.language);
  document.querySelector('#hub-nav').textContent = locale.hub.nav;
  profile.setAttribute('aria-busy', 'true');
  try {
    const data = await getSource(lang);
    if (token !== generation) return;
    renderSource(data.html, data.rev);

    document.querySelector('#source').textContent =
      locale.hub.source;
  } catch (e) {
    if (token === generation)
      profile.replaceChildren(
        create(
          'p',
          locale.hub.error + e.message,
          'status',
        ),
      );
  } finally {
    if (token === generation) profile.setAttribute('aria-busy', 'false');
  }
}
render();
