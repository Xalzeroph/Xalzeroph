import { availableParallelism } from 'node:os';

const DEFAULT_RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

const sleep = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(milliseconds) || 0)));

const retryDelayMs = (response, attempt, baseDelayMs, limited = false) => {
  const retryAfter = response?.headers?.get?.('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }
  const reset = Number(response?.headers?.get?.('x-ratelimit-reset'));
  if (response?.headers?.get?.('x-ratelimit-remaining') === '0' && reset > 0)
    return Math.max(0, reset * 1000 - Date.now()) + 1000;
  return limited ? 60_000 * 2 ** attempt : Math.min(8_000, baseDelayMs * 2 ** attempt);
};

export const createProfileSourceClient = ({
  username,
  token = '',
  maxAttempts = 4,
  baseDelayMs = 650,
} = {}) => {
  if (!username) throw new Error('createProfileSourceClient requires username.');

  const userAgent = String(username) + '-profile-readme';
  const githubHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': userAgent,
  };
  if (token) githubHeaders.Authorization = 'Bearer ' + token;

  // Search starts are serialized and spaced using the server-advertised resource limit.
  // All GitHub requests honor the same secondary-rate-limit cooldown.
  let cooldownUntil = 0;
  let searchTail = Promise.resolve();
  let lastSearchStart = 0;
  let searchInterval = 2000;
  const acquire = async (search) => {
    const wait = async () => {
      while (true) {
        const ready = Math.max(cooldownUntil, search ? lastSearchStart + searchInterval : 0);
        const delay = ready - Date.now();
        if (delay <= 0) break;
        await sleep(delay);
      }
      if (search) lastSearchStart = Date.now();
    };
    if (!search) return wait();
    const turn = searchTail.then(wait);
    searchTail = turn.catch(() => {});
    return turn;
  };
  // Event-driven admission; shrink on throttling and recover on successful requests.
  const ceiling = availableParallelism();
  let window = ceiling;
  let active = 0;
  let successes = 0;
  const waiting = [];
  let first = 0;
  const drain = () => {
    while (active < window && first < waiting.length) {
      active++;
      waiting[first++]();
    }
    if (first === waiting.length) {
      waiting.length = 0;
      first = 0;
    }
  };
  const enter = () => new Promise((resolve) => {
    waiting.push(resolve);
    drain();
  });
  const leave = () => {
    active--;
    drain();
  };
  const request = async (url, init = {}, options = {}) => {
    const retryableStatus = options.retryableStatus
      ? new Set(options.retryableStatus)
      : DEFAULT_RETRYABLE_STATUS;
    const attempts = Math.max(1, Number(options.maxAttempts || maxAttempts) || 1);
    let lastError = null;
    const endpoint = new URL(url);
    const github = endpoint.hostname === 'api.github.com';
    const search = github && endpoint.pathname.startsWith('/search/');

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      let response;
      if (github) await enter();
      try {
        if (github) await acquire(search);
        const signal = options.timeoutMs
          ? AbortSignal.timeout(options.timeoutMs)
          : init.signal;
        response = await fetch(url, signal ? { ...init, signal } : init);
        if (search) {
          const limit = Number(response.headers.get('x-ratelimit-limit'));
          if (limit > 0) searchInterval = Math.ceil(60_000 / limit);
        }
      } catch (error) {
        if (github) leave();
        lastError = error;
        if (attempt >= attempts - 1) throw error;
        await sleep(Math.min(8_000, baseDelayMs * 2 ** attempt));
        continue;
      }

      if (
        response.ok ||
        (options.allowNotFound && response.status === 404) ||
        options.acceptStatus?.includes(response.status)
      ) {
        if (github) {
          if (++successes >= window) {
            successes = 0;
            window = Math.min(ceiling, window + 1);
          }
          leave();
        }
        return response;
      }

      const body = await response.text().catch(() => '');
      const limited =
        response.status === 429 ||
        (response.status === 403 &&
          (Boolean(response.headers.get('retry-after')) ||
            response.headers.get('x-ratelimit-remaining') === '0' ||
            /(?:secondary rate limit|rate limit exceeded|abuse detection)/i.test(body)));
      const delay = retryDelayMs(response, attempt, baseDelayMs, limited);
      if (github) {
        if (limited) {
          window = Math.max(1, Math.floor(window / 2));
          successes = 0;
          cooldownUntil = Math.max(cooldownUntil, Date.now() + delay);
          console.warn('GitHub rate limit; respecting cooldown of ' + Math.ceil(delay / 1000) + 's.');
        }
        leave();
      }
      if ((retryableStatus.has(response.status) || limited) && attempt < attempts - 1) {
        if (!(github && limited)) await sleep(delay);
        continue;
      }

      const label = options.label || 'Source request';
      throw new Error(label + ' failed: ' + response.status + (body ? ' ' + body : ''));
    }

    throw (
      lastError || new Error((options.label || 'Source request') + ' failed without a response.')
    );
  };

  const fetchJsonOnce = async (url, { allowNotFound = false, ...init } = {}) => {
    const response = await request(
      url,
      {
        ...init,
        headers: { ...githubHeaders, ...(init.headers || {}) },
      },
      { label: 'GitHub API', allowNotFound },
    );
    return response.status === 404 ? null : response.json();
  };

  const pendingJson = new Map();
  const fetchJson = (url, options = {}) => {
    // Identical ordinary GETs share only their in-flight response, never stale data.
    if (Object.keys(options).length) return fetchJsonOnce(url, options);
    let pending = pendingJson.get(url);
    if (!pending) {
      pending = fetchJsonOnce(url).finally(() => pendingJson.delete(url));
      pendingJson.set(url, pending);
    }
    return pending;
  };

  const fetchPublicJson = async (url, extraHeaders = {}, options = {}) => {
    const response = await request(
      url,
      {
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/json',
          ...extraHeaders,
        },
      },
      { label: 'Public API', ...options },
    );
    return response.json();
  };

  const fetchPublicText = async (url, extraHeaders = {}, options = {}) => {
    const response = await request(
      url,
      {
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml',
          ...extraHeaders,
        },
      },
      { label: 'Public page', ...options },
    );
    return response.text();
  };

  const graphql = async (query, variables = {}) => {
    if (!token) throw new Error('GITHUB_TOKEN is required for contribution data.');
    const payload = await fetchJson('https://api.github.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (payload.errors?.length) {
      throw new Error('GitHub GraphQL failed: ' + JSON.stringify(payload.errors));
    }
    return payload.data;
  };

  const fetchRepositoryIndex = async () => {
    const all = [];
    for (let page = 1; ; page += 1) {
      const batch = await fetchJson(
        'https://api.github.com/users/' +
          encodeURIComponent(username) +
          '/repos?per_page=100&page=' +
          page +
          '&sort=full_name&type=owner',
      );
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  };

  return Object.freeze({
    request,
    fetchJson,
    fetchPublicJson,
    fetchPublicText,
    graphql,
    fetchRepositoryIndex,
  });
};

// Public inventory supplements original research statistics without conflating
// the ownership of a fork with authorship of its upstream project.
export async function fetchSupplementalRepositories(repos, infrastructureNames, fetchJson) {
  const entries = await Promise.all(
    repos
      .filter((r) => !r.private && (r.fork || infrastructureNames.has(r.name.toLowerCase())))
      .map(async (r) => {
        const detail = r.fork
          ? await fetchJson(r.url || 'https://api.github.com/repos/' + r.full_name).catch(() => r)
          : r;
        return {
          name: r.name,
          fullName: r.full_name,
          url: r.html_url,
          description: r.description || '',
          language: r.language || '',
          license: r.license?.spdx_id || '',
          homepage: r.homepage || '',
          createdAt: r.created_at || '',
          pushedAt: r.pushed_at || '',
          stars: Number(r.stargazers_count || 0),
          forks: Number(r.forks_count || 0),
          archived: Boolean(r.archived),
          defaultBranch: r.default_branch || '',
          repositoryClass: infrastructureNames.has(r.name.toLowerCase())
            ? 'infrastructure'
            : 'forked',
          upstream: detail.parent
            ? { name: detail.parent.full_name, url: detail.parent.html_url }
            : null,
        };
      }),
  );
  return {
    forked: entries.filter((r) => r.repositoryClass === 'forked'),
    infrastructure: entries.filter((r) => r.repositoryClass === 'infrastructure'),
  };
}
