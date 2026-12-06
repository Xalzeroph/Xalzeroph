// ORCID and Crossref are independent publication authorities.
export const extractOrcidId = (value) =>
  String(value || '')
    .match(/(?:orcid\.org\/)?(\d{4}-\d{4}-\d{4}-[\dX]{4})/i)?.[1]
    ?.toUpperCase() || '';

export async function collectPublications(client, orcidId, previousProfileData) {
  const { fetchPublicJson } = client;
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
      const externalIds = Array.isArray(work?.['external-ids']?.['external-id'])
        ? work['external-ids']['external-id']
        : [];
      const doi = externalIds.find(
        (item) => String(item?.['external-id-type'] || '').toLowerCase() === 'doi',
      );
      const externalUrl =
        doi?.['external-id-url']?.value ||
        work?.url?.value ||
        (doi?.['external-id-value'] ? `https://doi.org/${doi['external-id-value']}` : '');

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
        doi: doi?.['external-id-value'] || '',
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
    .map((v) => {
      const parts =
        (v.published || v['published-online'] || v['published-print'] || {})['date-parts']?.[0] ||
        [];
      const doi = String(v.DOI || '').trim();
      return {
        sources: ['crossref'],
        putCode: null,
        title: v.title?.[0] || '',
        subtitle: v.subtitle?.[0] || '',
        journal: v['container-title']?.[0] || '',
        type: v.type || '',
        date: parts.map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-'),
        year: parts[0] || null,
        url: doi ? 'https://doi.org/' + doi : v.URL || '',
        doi,
      };
    })
    .filter((v) => v.title);
  const previousWorks = Array.isArray(previousProfileData.publications)
    ? previousProfileData.publications
    : [];
  const publicationMap = new Map(),
    titleKeys = new Map();
  const normalizedTitle = (v) =>
    v.title
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\\p{L}\\p{N}]+/gu, ' ')
      .trim();
  for (const v of [
    ...liveOrcidWorks,
    ...liveCrossrefWorks,
    ...previousWorks.flatMap((v) => {
      const sources = (v.sources || ['orcid']).filter(
        (k) => publicationSource.sources[k] === 'unavailable',
      );
      return sources.length ? [{ ...v, sources }] : [];
    }),
  ]) {
    const title = normalizedTitle(v),
      doi = v.doi?.trim().toLowerCase(),
      existingKey = titleKeys.get(title),
      key = doi || existingKey || title,
      prior =
        publicationMap.get(key) ||
        (!doi || !publicationMap.get(existingKey)?.doi ? publicationMap.get(existingKey) : null);
    if (prior && existingKey && existingKey !== key) publicationMap.delete(existingKey);
    const merged = prior
      ? {
          ...Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== '')),
          ...Object.fromEntries(Object.entries(prior).filter(([, x]) => x != null && x !== '')),
          sources: [...new Set([...prior.sources, ...v.sources])],
        }
      : v;
    publicationMap.set(key, merged);
    titleKeys.set(title, key);
  }
  const publicWorks = [...publicationMap.values()].sort(
    (a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) || a.title.localeCompare(b.title),
  );

  return { publicWorks, publicationSource, crossrefWorksUrl };
}
