const DEFAULT_RETRYABLE_STATUS = Object.freeze([429, 500, 502, 503, 504]);

const sleep = milliseconds =>
  new Promise(resolve => setTimeout(resolve, Math.max(0, Number(milliseconds) || 0)));

const retryDelayMs = (response, attempt, baseDelayMs) => {
  const retryAfter = response?.headers?.get?.('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(15_000, seconds * 1000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(15_000, Math.max(0, date - Date.now()));
  }
  return Math.min(8_000, baseDelayMs * (2 ** attempt));
};

export const createProfileSourceClient = ({
  username,
  token = '',
  maxAttempts = 4,
  baseDelayMs = 650
} = {}) => {
  if (!username) throw new Error('createProfileSourceClient requires username.');

  const userAgent = String(username) + '-profile-readme';
  const githubHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': userAgent
  };
  if (token) githubHeaders.Authorization = 'Bearer ' + token;

  const request = async (url, init = {}, options = {}) => {
    const retryableStatus = new Set(options.retryableStatus || DEFAULT_RETRYABLE_STATUS);
    const attempts = Math.max(1, Number(options.maxAttempts || maxAttempts) || 1);
    let lastError = null;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      let response;
      try {
        response = await fetch(url, init);
      } catch (error) {
        lastError = error;
        if (attempt >= attempts - 1) throw error;
        await sleep(Math.min(8_000, baseDelayMs * (2 ** attempt)));
        continue;
      }

      if (response.ok) return response;

      const shouldRetry =
        retryableStatus.has(response.status) ||
        (response.status === 403 && Boolean(response.headers.get('retry-after')));

      if (shouldRetry && attempt < attempts - 1) {
        await sleep(retryDelayMs(response, attempt, baseDelayMs));
        continue;
      }

      const body = await response.text().catch(() => '');
      const label = options.label || 'Source request';
      throw new Error(label + ' failed: ' + response.status + (body ? ' ' + body : ''));
    }

    throw lastError || new Error((options.label || 'Source request') + ' failed without a response.');
  };

  const fetchJson = async (url, init = {}) => {
    const response = await request(url, {
      ...init,
      headers: { ...githubHeaders, ...(init.headers || {}) }
    }, { label: 'GitHub API' });
    return response.json();
  };

  const fetchPublicJson = async (url, extraHeaders = {}) => {
    const response = await request(url, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
        ...extraHeaders
      }
    }, { label: 'Public API' });
    return response.json();
  };

  const fetchPublicText = async (url, extraHeaders = {}) => {
    const response = await request(url, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml',
        ...extraHeaders
      }
    }, { label: 'Public page' });
    return response.text();
  };

  const graphql = async (query, variables = {}) => {
    if (!token) throw new Error('GITHUB_TOKEN is required for contribution data.');
    const payload = await fetchJson('https://api.github.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables })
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
        'https://api.github.com/users/' + encodeURIComponent(username) +
        '/repos?per_page=100&page=' + page + '&sort=full_name&type=owner'
      );
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  };

  return Object.freeze({
    fetchJson,
    fetchPublicJson,
    fetchPublicText,
    graphql,
    fetchRepositoryIndex
  });
};
