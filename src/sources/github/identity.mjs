import crypto from 'node:crypto';
import { socialBrand } from '../../presentation/icons/catalog.mjs';
import { extractOrcidId } from '../publications.mjs';
const LANGUAGE_COLOR_CATALOG_URL =
  'https://raw.githubusercontent.com/ozh/github-colors/master/colors.json';

export async function collectGithubIdentity(
  client,
  username,
  previousProfileData,
  configuredOrcid,
) {
  const { fetchJson, fetchPublicJson } = client;
  const [githubProfile, githubSocialAccounts, liveLanguageColorCatalog, githubOrganizations] =
    await Promise.all([
      fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}`),
      fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}/social_accounts`),
      fetchPublicJson(LANGUAGE_COLOR_CATALOG_URL).catch(() => null),
      fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}/orgs?per_page=100`),
    ]);

  const namespaceRoot = username.toLowerCase();
  const internalNamespaces = new Set([
    namespaceRoot,
    ...(Array.isArray(githubOrganizations) ? githubOrganizations : [])
      .map((item) =>
        String(item?.login || '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean),
  ]);
  const isInternalNamespace = (value) => {
    const candidate = String(value || '')
      .trim()
      .toLowerCase();
    return (
      Boolean(candidate) &&
      (internalNamespaces.has(candidate) ||
        candidate.startsWith(namespaceRoot + '-') ||
        candidate.startsWith(namespaceRoot + '_') ||
        candidate.startsWith(namespaceRoot + '.'))
    );
  };

  const previousLanguageColorAuthority =
    previousProfileData.visualModel?.languageColorAuthority || {};
  const previousLanguageColors =
    previousLanguageColorAuthority.colors &&
    typeof previousLanguageColorAuthority.colors === 'object'
      ? previousLanguageColorAuthority.colors
      : {};
  const languageColorCatalog =
    liveLanguageColorCatalog && typeof liveLanguageColorCatalog === 'object'
      ? liveLanguageColorCatalog
      : Object.fromEntries(
          Object.entries(previousLanguageColors).map(([name, color]) => [name, { color }]),
        );
  const languageColorCatalogMode =
    liveLanguageColorCatalog && typeof liveLanguageColorCatalog === 'object'
      ? 'live'
      : Object.keys(previousLanguageColors).length
        ? 'stale-fallback'
        : 'deterministic-fallback';
  const languageColorCatalogHash =
    liveLanguageColorCatalog && typeof liveLanguageColorCatalog === 'object'
      ? crypto.createHash('sha256').update(JSON.stringify(liveLanguageColorCatalog)).digest('hex')
      : String(previousLanguageColorAuthority.catalogHash || '');

  const orcidId =
    [
      ...(Array.isArray(githubSocialAccounts) ? githubSocialAccounts.map((item) => item?.url) : []),
      githubProfile.blog,
      configuredOrcid,
      previousProfileData.identity?.orcid?.url,
    ]
      .map(extractOrcidId)
      .find(Boolean) || '';

  const profileAuthority = {
    login: githubProfile.login || username,
    name: githubProfile.name || githubProfile.login || username,
    bio: githubProfile.bio || '',
    blog: githubProfile.blog || '',
    location: githubProfile.location || '',
    company: githubProfile.company || '',
    hireable: Boolean(githubProfile.hireable),
    avatarUrl: githubProfile.avatar_url || '',
    profileUrl: githubProfile.html_url || `https://github.com/${username}`,
    followers: Number(githubProfile.followers || 0),
    following: Number(githubProfile.following || 0),
    publicRepos: Number(githubProfile.public_repos || 0),
    createdAt: githubProfile.created_at || '',
    updatedAt: githubProfile.updated_at || '',
    social: (Array.isArray(githubSocialAccounts) ? githubSocialAccounts : [])
      .map((item) => ({
        provider: String(item.provider || 'generic'),
        url: String(item.url || ''),
        ...socialBrand(item.provider, item.url),
      }))
      .filter((item) => item.url)
      .sort((a, b) => a.provider.localeCompare(b.provider) || a.url.localeCompare(b.url)),
    orcid: orcidId
      ? {
          id: orcidId,
          url: `https://orcid.org/${orcidId}`,
        }
      : null,
  };

  const canonicalProfileWebsite = (() => {
    const raw = String(profileAuthority.blog || '').trim();
    if (!raw) return '';
    const candidate = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw.replace(/^\/+/, '');
    try {
      return new URL(candidate).toString();
    } catch {
      return '';
    }
  })();

  return {
    profileAuthority,
    namespaceRoot,
    internalNamespaces,
    isInternalNamespace,
    languageColorCatalog,
    previousLanguageColors,
    languageColorCatalogMode,
    languageColorCatalogHash,
    orcidId,
    canonicalProfileWebsite,
    LANGUAGE_COLOR_CATALOG_URL,
  };
}

const titleCaseTopic = (slug) =>
  String(slug || '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) =>
      /^[a-z]{1,3}$/.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');

export async function collectGithubAchievements(client, username, previousProfileData) {
  const githubProfileHtml = await client
    .fetchPublicText('https://github.com/' + encodeURIComponent(username))
    .catch(() => '');
  return (() => {
    const normalizePrevious = (items) =>
      (Array.isArray(items) ? items : [])
        .map((item) => {
          const slug = String(item?.slug || '').trim();
          const imageUrl = String(item?.imageUrl || '').trim();
          if (!slug || !/^https:\/\/github\.githubassets\.com\//.test(imageUrl)) return null;
          const name = String(item?.name || '').trim() || titleCaseTopic(slug);
          return {
            slug,
            name,
            multiplier: Math.max(1, Number(item?.multiplier || 1)),
            imageUrl,
            imageAlt: String(item?.imageAlt || '').trim() || 'Achievement: ' + name,
            url:
              'https://github.com/' +
              encodeURIComponent(username) +
              '?achievement=' +
              encodeURIComponent(slug) +
              '&tab=achievements',
          };
        })
        .filter(Boolean);

    if (!githubProfileHtml) {
      return normalizePrevious(previousProfileData.achievements);
    }

    const imageBySlug = new Map();
    for (const imageMatch of githubProfileHtml.matchAll(/<img\b[^>]*>/gi)) {
      const imageTag = imageMatch[0];
      const detailMatch = imageTag.match(
        /\bdata-hovercard-url="\/users\/[^"]+\/achievements\/([^/"]+)\/detail[^"]*"/i,
      );
      if (!detailMatch) continue;

      const slug = decodeURIComponent(String(detailMatch[1] || '')).trim();
      const srcMatch = imageTag.match(/\bsrc="([^"]+)"/i);
      if (!slug || !srcMatch) continue;

      const imageUrl = String(srcMatch[1] || '').replaceAll('&amp;', '&');
      if (!/^https:\/\/github\.githubassets\.com\//.test(imageUrl)) continue;

      const altMatch = imageTag.match(/\balt="([^"]+)"/i);
      imageBySlug.set(slug, {
        imageUrl,
        imageAlt: String(altMatch?.[1] || '').trim(),
      });
    }

    const found = [];
    const seen = new Set();
    const pattern = /href="[^"]*\?achievement=([^"&]+)(?:&amp;|&)tab=achievements"[^>]*>/g;
    let match;
    while ((match = pattern.exec(githubProfileHtml))) {
      const slug = decodeURIComponent(String(match[1] || '')).trim();
      if (!slug || seen.has(slug)) continue;

      const anchorEnd = githubProfileHtml.indexOf('</a>', match.index);
      const anchorHtml = anchorEnd >= 0 ? githubProfileHtml.slice(match.index, anchorEnd + 4) : '';
      const multiplierMatch = anchorHtml.match(/>\s*[x×](\d+)\s*</i);
      const multiplier = multiplierMatch ? Number(multiplierMatch[1]) : 1;
      const image = imageBySlug.get(slug);
      if (!image?.imageUrl) continue;

      const fallbackName = titleCaseTopic(slug);
      const imageAlt = image.imageAlt || 'Achievement: ' + fallbackName;
      const name = imageAlt.replace(/^Achievement:\s*/i, '').trim() || fallbackName;

      seen.add(slug);
      found.push({
        slug,
        name,
        multiplier,
        imageUrl: image.imageUrl,
        imageAlt,
        url:
          'https://github.com/' +
          encodeURIComponent(username) +
          '?achievement=' +
          encodeURIComponent(slug) +
          '&tab=achievements',
      });
    }

    return found.sort((a, b) => a.name.localeCompare(b.name));
  })();
}
