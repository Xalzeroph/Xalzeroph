const ENTITY_MAP = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
});

const decodeEntity = (token) => {
  const value = String(token || '');
  if (/^#x[0-9a-f]+$/i.test(value)) {
    const point = Number.parseInt(value.slice(2), 16);
    return Number.isFinite(point) ? String.fromCodePoint(point) : '';
  }
  if (/^#\d+$/.test(value)) {
    const point = Number.parseInt(value.slice(1), 10);
    return Number.isFinite(point) ? String.fromCodePoint(point) : '';
  }
  return ENTITY_MAP[value.toLowerCase()] ?? '&' + value + ';';
};

const decodeEntities = (value) =>
  String(value || '').replace(/&([^;\s]+);/g, (_, token) => decodeEntity(token));

const cleanText = (value) =>
  decodeEntities(
    String(value || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();

const parseAttributes = (tag) => {
  const attributes = {};
  for (const match of String(tag || '').matchAll(
    /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g,
  )) {
    attributes[String(match[1] || '').toLowerCase()] = decodeEntities(
      match[2] ?? match[3] ?? match[4] ?? '',
    );
  }
  return attributes;
};

const resolveUrl = (value, baseUrl) => {
  const raw = decodeEntities(String(value || '').trim());
  if (!raw) return '';
  try {
    return new URL(raw, baseUrl).toString();
  } catch {
    return '';
  }
};

const firstTagText = (source, names) => {
  for (const rawName of names) {
    const name = String(rawName || '').replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
    const match = String(source || '').match(
      new RegExp(
        '<(?:[\\w.-]+:)?' + name + '\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?' + name + '>',
        'i',
      ),
    );
    const value = cleanText(match?.[1] || '');
    if (value) return value;
  }
  return '';
};

const isoDate = (value) => {
  const timestamp = Date.parse(String(value || '').trim());
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
};

export const discoverSyndicationFeed = (html, pageUrl) => {
  const accepted = new Set(['application/rss+xml', 'application/atom+xml']);
  for (const match of String(html || '').matchAll(/<link\b[^>]*>/gi)) {
    const attributes = parseAttributes(match[0]);
    const rel = String(attributes.rel || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const type = String(attributes.type || '').toLowerCase();
    if (!rel.includes('alternate') || !accepted.has(type)) continue;

    const url = resolveUrl(attributes.href, pageUrl);
    if (!url) continue;
    return Object.freeze({ url, type });
  }
  return null;
};

const parseRssItems = (source, feedUrl) => {
  const items = [];
  for (const match of String(source || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const body = match[1];
    const title = firstTagText(body, ['title']);
    const link = resolveUrl(firstTagText(body, ['link']) || firstTagText(body, ['guid']), feedUrl);
    const publishedAt = isoDate(firstTagText(body, ['pubDate', 'date', 'updated', 'published']));
    if (!title || !link) continue;
    items.push({ title, url: link, publishedAt });
  }
  return items;
};

const parseAtomItems = (source, feedUrl) => {
  const items = [];
  for (const match of String(source || '').matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) {
    const body = match[1];
    const title = firstTagText(body, ['title']);

    let link = '';
    for (const linkMatch of body.matchAll(/<link\b[^>]*>/gi)) {
      const attributes = parseAttributes(linkMatch[0]);
      const rel = String(attributes.rel || 'alternate').toLowerCase();
      if (rel !== 'alternate' && rel !== '') continue;
      link = resolveUrl(attributes.href, feedUrl);
      if (link) break;
    }
    if (!link) {
      link = resolveUrl(firstTagText(body, ['id']), feedUrl);
    }

    const publishedAt = isoDate(firstTagText(body, ['published', 'updated', 'date']));
    if (!title || !link) continue;
    items.push({ title, url: link, publishedAt });
  }
  return items;
};

export const parseSyndicationFeed = (source, feedUrl) => {
  const raw = String(source || '');
  const parsed = /<feed\b/i.test(raw) ? parseAtomItems(raw, feedUrl) : parseRssItems(raw, feedUrl);

  const unique = new Map();
  for (const item of parsed) {
    const key = item.url || item.title;
    if (!key || unique.has(key)) continue;
    unique.set(
      key,
      Object.freeze({
        title: item.title,
        url: item.url,
        publishedAt: item.publishedAt || '',
      }),
    );
  }

  return Object.freeze(
    [...unique.values()].sort(
      (a, b) =>
        (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0) ||
        a.title.localeCompare(b.title),
    ),
  );
};

export async function collectWriting(client, canonicalProfileWebsite, previousProfileData) {
  const { fetchPublicText } = client;
  const previousWritingAuthority =
    previousProfileData.writing && typeof previousProfileData.writing === 'object'
      ? previousProfileData.writing
      : { siteUrl: canonicalProfileWebsite, feedUrl: '', feedType: '', items: [] };

  let writingAuthority = {
    siteUrl: canonicalProfileWebsite,
    feedUrl: '',
    feedType: '',
    items: [],
  };

  if (canonicalProfileWebsite) {
    const siteHtml = await fetchPublicText(canonicalProfileWebsite).catch(() => null);
    if (siteHtml === null) {
      writingAuthority = previousWritingAuthority;
    } else {
      const discoveredFeed = discoverSyndicationFeed(siteHtml, canonicalProfileWebsite);
      if (discoveredFeed) {
        const feedText = await fetchPublicText(discoveredFeed.url, {
          Accept:
            'application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
        }).catch(() => null);

        if (feedText === null) {
          writingAuthority =
            String(previousWritingAuthority.feedUrl || '') === discoveredFeed.url
              ? previousWritingAuthority
              : writingAuthority;
        } else {
          writingAuthority = {
            siteUrl: canonicalProfileWebsite,
            feedUrl: discoveredFeed.url,
            feedType: discoveredFeed.type,
            items: [...parseSyndicationFeed(feedText, discoveredFeed.url)],
          };
        }
      }
    }
  }

  const writingItems = Array.isArray(writingAuthority.items)
    ? writingAuthority.items
        .map((item) => ({
          title: String(item?.title || '').trim(),
          url: String(item?.url || '').trim(),
          publishedAt: String(item?.publishedAt || '').trim(),
        }))
        .filter((item) => item.title && /^https?:\/\//.test(item.url))
        .sort(
          (a, b) =>
            (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0) ||
            a.title.localeCompare(b.title),
        )
    : [];

  writingAuthority = {
    siteUrl: canonicalProfileWebsite,
    feedUrl: String(writingAuthority.feedUrl || ''),
    feedType: String(writingAuthority.feedType || ''),
    items: writingItems,
  };

  return { writingAuthority, writingItems };
}
