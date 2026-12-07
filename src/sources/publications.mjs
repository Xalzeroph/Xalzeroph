// Discovery establishes ownership; identifier-resolved registries enrich the same work.
export const extractOrcidId = (value) =>
  String(value || '')
    .match(/(?:orcid\.org\/)?(\d{4}-\d{4}-\d{4}-[\dX]{4})/i)?.[1]
    ?.toUpperCase() || '';

const normalizeDoi = (value) =>
  String(value || '').trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '').toLowerCase();
const normalizeName = (value) =>
  String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const dateParts = (parts = []) => parts.map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');
const present = (v) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0);
const overlay = (...records) => Object.assign({}, ...records.map((r) =>
  Object.fromEntries(Object.entries(r || {}).filter(([, v]) => present(v))),
));
const identifierKey = (v) => v.type + ':' + String(v.value).trim().toLowerCase();
const unique = (items, key) => [...new Map(items.map((v) => [key(v), v])).values()];
const decode = (value) => String(value || '').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, key) => {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  if (key[0] !== '#') return named[key.toLowerCase()] ?? all;
  const number = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
  return number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : all;
});
const plain = (value) => decode(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const httpUrl = (value, base) => {
  if (!value) return '';
  try {
    const url = new URL(value, base);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
};
const crossrefAuthors = (authors = []) => authors.map((a) => ({
  name: a.name || [a.given, a.family].filter(Boolean).join(' '),
  orcid: extractOrcidId(a.ORCID),
  affiliations: (a.affiliation || []).map((v) => v.name).filter(Boolean),
})).filter((a) => a.name);
const orcidAuthors = (work) => (work?.contributors?.contributor || []).map((a) => ({
  name: a['credit-name']?.value || '',
  orcid: extractOrcidId(a['contributor-orcid']?.path || a['contributor-orcid']?.uri),
})).filter((a) => a.name);
const orcidIdentifiers = (work) => (work?.['external-ids']?.['external-id'] || [])
  .filter((v) => !v['external-id-relationship'] || v['external-id-relationship'] === 'self')
  .map((v) => ({
    type: String(v['external-id-type'] || '').toLowerCase(),
    value: v['external-id-normalized']?.value || v['external-id-value'],
    url: v['external-id-url']?.value || '',
  })).filter((v) => v.type && v.value);
const publicationLinks = (items) => unique(items.filter((v) => v.url), (v) => v.url);
const publicationTypes = new Map([
  ['proceedings-article', 'conference-paper'], ['journal-article', 'journal-article'],
  ['posted-content', 'preprint'], ['book-chapter', 'book-chapter'],
  ['book', 'book'], ['monograph', 'book'], ['dissertation', 'dissertation'],
  ['report', 'report'], ['dataset', 'dataset'], ['software', 'software'],
]);
const relationLinks = (relations = {}) => Object.entries(relations).flatMap(([role, entries]) =>
  (Array.isArray(entries) ? entries : []).map((v) => ({
    role: /supplement/i.test(role) ? 'supplement' : 'related',
    url: v['id-type'] === 'doi' ? 'https://doi.org/' + normalizeDoi(v.id) : httpUrl(v.id),
  })),
);
const crossrefWork = (v) => {
  const parts = (v.published || v['published-online'] || v['published-print'] || {})['date-parts']?.[0] || [];
  const doi = normalizeDoi(v.DOI);
  return {
    sources: ['crossref'],
    title: v.title?.[0] || '',
    subtitle: v.subtitle?.[0] || '',
    journal: v['container-title']?.[0] || v.event?.name || '',
    shortVenue: v['short-container-title']?.[0] || v.event?.acronym || '',
    publisher: v.publisher || '',
    type: publicationTypes.get(v.type) || v.type || '',
    date: dateParts(parts),
    year: parts[0] || null,
    url: v.resource?.primary?.URL || v.URL || (doi ? 'https://doi.org/' + doi : ''),
    doi,
    identifiers: doi ? [{ type: 'doi', value: doi, url: 'https://doi.org/' + doi }] : [],
    authors: crossrefAuthors(v.author),
    volume: v.volume || '',
    issue: v.issue || '',
    pages: v.page || '',
    articleNumber: v['article-number'] || '',
    abstract: plain(v.abstract),
    links: relationLinks(v.relation),
    citationCount: typeof v['is-referenced-by-count'] === 'number' ? v['is-referenced-by-count'] : null,
    registry: 'crossref',
    registryRevision: v.indexed?.['date-time'] || '',
  };
};
const dataciteWork = (v) => {
  const doi = normalizeDoi(v.doi);
  return {
    sources: ['datacite'],
    title: v.titles?.[0]?.title || '',
    journal: v.container?.title || '',
    publisher: v.publisher?.name || v.publisher || '',
    type: ({ JournalArticle: 'journal-article', ConferencePaper: 'conference-paper', Preprint: 'preprint', Book: 'book', BookChapter: 'book-chapter', Dissertation: 'dissertation', Dataset: 'dataset', Software: 'software', Report: 'report' })[v.types?.resourceTypeGeneral] || v.types?.resourceTypeGeneral || '',
    date: String(v.publicationYear || ''),
    year: v.publicationYear || null,
    url: v.url || (doi ? 'https://doi.org/' + doi : ''),
    doi,
    identifiers: doi ? [{ type: 'doi', value: doi, url: 'https://doi.org/' + doi }] : [],
    authors: (v.creators || []).map((a) => ({
      name: [a.givenName, a.familyName].filter(Boolean).join(' ') || a.name || '',
      orcid: extractOrcidId(a.nameIdentifiers?.find((id) => id.nameIdentifierScheme === 'ORCID')?.nameIdentifier),
      affiliations: (a.affiliation || []).map((f) => typeof f === 'string' ? f : f.name).filter(Boolean),
    })).filter((a) => a.name),
    volume: v.container?.volume || '',
    issue: v.container?.issue || '',
    pages: [v.container?.firstPage, v.container?.lastPage].filter(Boolean).join('–'),
    abstract: plain(v.descriptions?.find((d) => d.descriptionType === 'Abstract')?.description),
    links: (v.relatedIdentifiers || []).map((r) => ({
      role: r.resourceTypeGeneral === 'Software' ? 'code' : r.resourceTypeGeneral === 'Dataset' ? 'dataset' : 'related',
      url: r.relatedIdentifierType === 'DOI' ? 'https://doi.org/' + normalizeDoi(r.relatedIdentifier) : httpUrl(r.relatedIdentifier),
    })),
    registry: 'datacite',
    registryRevision: v.updated || '',
  };
};
// Highwire citation metadata is publisher-independent and preserves author order.
const citationMetadata = (html, url, doi) => {
  const values = new Map();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = new Map([...match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
      .map((v) => [v[1].toLowerCase(), decode(v[2] ?? v[3] ?? v[4])]));
    const name = attributes.get('name')?.toLowerCase(), content = attributes.get('content');
    if (!name?.startsWith('citation_') || !content) continue;
    const entries = values.get(name) || [];
    entries.push(content);
    values.set(name, entries);
  }
  const get = (key) => values.get('citation_' + key)?.[0] || '';
  if (doi && get('doi') && normalizeDoi(get('doi')) !== doi) return {};
  if (!get('title')) return {};
  return {
    title: get('title'),
    journal: get('journal_title') || get('conference_title') || get('book_title'),
    shortVenue: get('journal_abbrev') || get('conference_abbrev'),
    date: (get('publication_date') || get('date')).replace(/\//g, '-'),
    authors: (values.get('citation_author') || []).map((name) => ({ name })),
    volume: get('volume'),
    issue: get('issue'),
    pages: [get('firstpage'), get('lastpage')].filter(Boolean).join('–'),
    abstract: plain(get('abstract')),
    links: (values.get('citation_pdf_url') || []).map((value) => ({ role: 'pdf', url: httpUrl(value, url) })),
  };
};
const enrichAuthors = (authors, ownAuthors, orcidId) => {
  const ownNames = new Set(ownAuthors.filter((a) => a.orcid === orcidId).map((a) => normalizeName(a.name)));
  const counts = new Map();
  for (const a of authors) {
    const name = normalizeName(a.name);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return authors.map((a) => ({
    ...a,
    self: Boolean(orcidId && (a.orcid === orcidId || (!a.orcid && ownNames.has(normalizeName(a.name)) && counts.get(normalizeName(a.name)) === 1))),
  }));
};
export async function collectPublications(client, orcidId, previousProfileData) {
  const { fetchPublicJson, fetchPublicText } = client;
  const crossrefWorksUrl = orcidId
    ? 'https://api.crossref.org/works?filter=orcid:' + encodeURIComponent(orcidId)
    : '';
  async function fetchCrossrefWorks() {
    if (!orcidId) return [];
    const rows = 1000,
      items = [];
    let cursor = '*';
    while (cursor) {
      const payload = await fetchPublicJson(
        crossrefWorksUrl + '&rows=' + rows + '&cursor=' + encodeURIComponent(cursor),
      );
      const page = payload?.message?.items;
      if (!Array.isArray(page)) throw Error('Invalid Crossref works response');
      items.push(...page);
      if (page.length < rows) break;
      cursor = payload.message['next-cursor'];
    }
    return items;
  }
  const publicationTask = orcidId
    ? Promise.all([
        fetchPublicJson(`https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`, {
          Accept: 'application/json',
        }).catch(() => null),
        fetchCrossrefWorks().catch(() => null),
      ])
    : Promise.resolve([{ group: [] }, []]);

  const [orcidWorksPayload, crossrefWorksPayload] = await publicationTask;
  const publicationSource = {
    status: !orcidId
      ? 'not-configured'
      : Array.isArray(orcidWorksPayload?.group) && Array.isArray(crossrefWorksPayload)
        ? 'available'
        : !Array.isArray(orcidWorksPayload?.group) && !Array.isArray(crossrefWorksPayload)
          ? 'unavailable'
          : 'partial',
    url: orcidId ? `https://orcid.org/${orcidId}` : null,
    sources: {
      orcid: Array.isArray(orcidWorksPayload?.group) ? 'available' : 'unavailable',
      crossref: Array.isArray(crossrefWorksPayload) ? 'available' : 'unavailable',
    },
  };
  const liveOrcidWorks = (Array.isArray(orcidWorksPayload?.group) ? orcidWorksPayload.group : [])
    .map((group) => (Array.isArray(group?.['work-summary']) ? group['work-summary'][0] : null))
    .filter(Boolean)
    .map((work) => {
      const publicationDate = work?.['publication-date'] || {};
      const year = publicationDate?.year?.value || '';
      const month = publicationDate?.month?.value || '';
      const day = publicationDate?.day?.value || '';
      const date = [year, month, day].filter(Boolean).join('-');
      const identifiers = orcidIdentifiers(work);
      const doi = identifiers.find((item) => item.type === 'doi');
      const externalUrl =
        work?.url?.value || doi?.url || (doi?.value ? 'https://doi.org/' + normalizeDoi(doi.value) : '');

      return {
        sources: ['orcid'],
        putCode: work?.['put-code'] ?? null,
        title: work?.title?.title?.value || '',
        subtitle: work?.title?.subtitle?.value || '',
        journal: work?.['journal-title']?.value || '',
        type: work?.type || '',
        date,
        year: year ? Number(year) : null,
        url:
          externalUrl ||
          (work?.['put-code'] != null
            ? `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/work/${work['put-code']}`
            : ''),
        doi: normalizeDoi(doi?.value),
        identifiers,
        orcidRevision: String(work?.['last-modified-date']?.value || ''),
      };
    })
    .filter((work) => work.title)
    .sort(
      (a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) || a.title.localeCompare(b.title),
    );

  // An exact ORCID association is required; name matches never establish authorship.
  const liveCrossrefWorks = (crossrefWorksPayload || [])
    .filter((v) => (v.author || []).some((a) => extractOrcidId(a.ORCID) === orcidId))
    .map(crossrefWork)
    .filter((v) => v.title);
  const previousWorks = Array.isArray(previousProfileData.publications)
    ? previousProfileData.publications
    : [];
  const publicationMap = new Map(), aliases = new Map();
  const previousById = new Map();
  const keys = (v) => [
    ...(v.doi ? ['doi:' + normalizeDoi(v.doi)] : []),
    ...(v.identifiers || []).map(identifierKey),
    ...(v.putCode != null ? ['orcid:' + v.putCode] : []),
    ...(!v.doi && !(v.identifiers || []).length ? ['title:' + normalizeName(v.title) + ':' + (v.year || '')] : []),
  ];
  for (const v of previousWorks) for (const key of keys(v)) previousById.set(key, v);
  for (const v of [
    ...liveOrcidWorks,
    ...liveCrossrefWorks,
    ...previousWorks.flatMap((v) => {
      const sources = (v.discoverySources || (v.putCode != null ? ['orcid'] : ['crossref'])).filter((k) => publicationSource.sources[k] === 'unavailable');
      return sources.length ? [{ ...v, sources }] : [];
    }),
  ]) {
    const identities = keys(v);
    const matches = new Set(identities.map((key) => aliases.get(key)).filter(Boolean));
    const key = matches.values().next().value || identities[0];
    if (!key) continue;
    const records = [...matches].map((id) => publicationMap.get(id));
    const merged = overlay(...records, v);
    merged.sources = [...new Set([...records.flatMap((r) => r.sources || []), ...v.sources])];
    merged.discoverySources = merged.sources;
    merged.identifiers = unique([...records.flatMap((r) => r.identifiers || []), ...(v.identifiers || [])], identifierKey);
    for (const oldKey of matches) if (oldKey !== key) publicationMap.delete(oldKey);
    publicationMap.set(key, merged);
    for (const id of [...identities, ...keys(merged)]) aliases.set(id, key);
  }
  const registryByDoi = new Map(liveCrossrefWorks.filter((v) => v.doi).map((v) => [v.doi, v]));
  // Reuse successful enrichment for unchanged registry/ORCID revisions. Refresh
  // periodically even if the discovery record does not change.
  const today = new Date().toISOString().slice(0, 10);
  const requestOptions = { maxAttempts: 1, timeoutMs: 12000 };
  const optionalJson = (url, headers = {}) => fetchPublicJson(url, headers, requestOptions).catch(() => null);
  const optionalText = (url) => fetchPublicText(url, {}, requestOptions).catch(() => '');
  const publicWorks = await Promise.all([...publicationMap.values()].map(async (v) => {
    const previous = keys(v).map((key) => previousById.get(key)).find(Boolean);
    const registry = registryByDoi.get(v.doi);
    const fresh = previous?.enrichmentDate &&
      Date.parse(today) - Date.parse(previous.enrichmentDate) < 30 * 86400000 &&
      (!v.orcidRevision || previous.orcidRevision === v.orcidRevision) &&
      (!registry?.registryRevision || previous.registryRevision === registry.registryRevision);
    if (fresh) return overlay(v, previous, {
      sources: [...new Set([...(previous.sources || []), ...v.sources])],
      discoverySources: v.discoverySources,
      putCode: v.putCode,
      orcidRevision: v.orcidRevision,
      authors: previous.authors,
      links: previous.links,
      identifiers: unique([...(previous.identifiers || []), ...v.identifiers], identifierKey),
    });
    const orcidTask = v.putCode != null && orcidId
      ? optionalJson('https://pub.orcid.org/v3.0/' + encodeURIComponent(orcidId) + '/work/' + v.putCode, { Accept: 'application/json' })
      : Promise.resolve(null);
    const registryTask = registry ? Promise.resolve(registry) : v.doi
      ? optionalJson('https://api.crossref.org/works/' + encodeURIComponent(v.doi)).then(async (payload) => {
          if (payload?.message?.DOI) return crossrefWork(payload.message);
          const result = await optionalJson('https://api.datacite.org/dois/' + encodeURIComponent(v.doi));
          return result?.data?.attributes ? dataciteWork(result.data.attributes) : {};
        })
      : Promise.resolve({});
    const [orcid, registered] = await Promise.all([orcidTask, registryTask]);
    const destination = httpUrl(registered.url || orcid?.url?.value || v.url);
    const publisher = destination && !destination.includes('pub.orcid.org/')
      ? citationMetadata(await optionalText(destination), destination, v.doi)
      : {};
    const merged = overlay(previous, v, registered, publisher);
    merged.discoverySources = v.discoverySources;
    const ownAuthors = orcidAuthors(orcid);
    const ownerEvidence = ownAuthors.length ? ownAuthors : (previous?.authors || [])
      .filter((person) => person.self).map((person) => ({ ...person, orcid: orcidId }));
    const authorList = registered.authors?.length ? registered.authors :
      publisher.authors?.length ? publisher.authors : previous?.authors?.length ? previous.authors : ownAuthors;
    merged.authors = enrichAuthors(authorList, ownerEvidence, orcidId);
    merged.identifiers = unique([...(previous?.identifiers || []), ...v.identifiers, ...(registered.identifiers || []), ...orcidIdentifiers(orcid)], identifierKey);
    merged.sources = [...new Set([...v.sources, ...(registered.sources || []), ...(publisher.title ? ['publisher'] : [])])];
    merged.links = publicationLinks([
      ...(publisher.links || []), ...(registered.links || []),
      ...(v.doi ? [{ role: 'doi', url: 'https://doi.org/' + v.doi }] : []),
      ...(registered.registry === 'crossref' && v.doi ? [{ role: 'bibtex', url: 'https://api.crossref.org/works/' + encodeURIComponent(v.doi) + '/transform/application/x-bibtex' }] : []),
      ...(previous?.links || []),
    ]);
    merged.url = destination || v.url;
    merged.enrichmentDate = registered.registry || publisher.title ? today : previous?.enrichmentDate || '';
    return merged;
  }));
  publicWorks.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || a.title.localeCompare(b.title));

  return { publicWorks, publicationSource, crossrefWorksUrl };
}
