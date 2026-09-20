import crypto from 'node:crypto';

const OWNER = process.env.PROFILE_OWNER || 'Xalzeroph';
const PROFILE_REPO = process.env.PROFILE_REPO || 'Xalzeroph';
const APP_ID = process.env.GITHUB_APP_ID || '';
const PRIVATE_KEY = (process.env.GITHUB_APP_PRIVATE_KEY || '').replace(/\\n/g, '\n');
const WEBHOOK_SECRET = process.env.GITHUB_WEBHOOK_SECRET || '';

const INTERESTING_EVENTS = new Set([
  'push',
  'repository',
  'star',
  'fork',
  'release',
  'public'
]);

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  });

const base64url = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const verifyWebhook = (rawBody, signature) => {
  if (!WEBHOOK_SECRET || !signature?.startsWith('sha256=')) return false;

  const expected = 'sha256=' + crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);

  return expectedBuffer.length === actualBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, actualBuffer);
};

const createAppJwt = () => {
  if (!APP_ID || !PRIVATE_KEY) {
    throw new Error('GitHub App credentials are not configured.');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(JSON.stringify({
    iat: now - 60,
    exp: now + 540,
    iss: APP_ID
  }));

  const signingInput = header + '.' + payload;
  const signature = crypto.sign(
    'RSA-SHA256',
    Buffer.from(signingInput),
    PRIVATE_KEY
  );

  return signingInput + '.' + base64url(signature);
};

const installationToken = async (installationId) => {
  const jwt = createAppJwt();
  const response = await fetch(
    'https://api.github.com/app/installations/' + installationId + '/access_tokens',
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + jwt,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'xalzeroph-profile-sync'
      }
    }
  );

  if (!response.ok) {
    throw new Error(
      'Installation token failed: ' +
      response.status +
      ' ' +
      await response.text()
    );
  }

  const data = await response.json();
  return data.token;
};

const dispatchProfileRefresh = async ({ token, event, action, repository, delivery }) => {
  const response = await fetch(
    'https://api.github.com/repos/' +
      encodeURIComponent(OWNER) +
      '/' +
      encodeURIComponent(PROFILE_REPO) +
      '/dispatches',
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'xalzeroph-profile-sync'
      },
      body: JSON.stringify({
        event_type: 'source-updated',
        client_payload: {
          event,
          action: action || null,
          repository: repository || null,
          delivery: delivery || null
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error(
      'Profile dispatch failed: ' +
      response.status +
      ' ' +
      await response.text()
    );
  }
};

export async function GET() {
  return json({
    ok: true,
    service: 'xalzeroph-profile-sync',
    mode: 'event-driven'
  });
}

export async function POST(request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  const event = request.headers.get('x-github-event') || '';
  const delivery = request.headers.get('x-github-delivery') || '';

  if (!verifyWebhook(rawBody, signature)) {
    return json({ ok: false, error: 'invalid signature' }, 401);
  }

  if (event === 'ping') {
    return json({ ok: true, event: 'ping' });
  }

  if (!INTERESTING_EVENTS.has(event)) {
    return json({ ok: true, ignored: true, event }, 202);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: 'invalid JSON' }, 400);
  }

  const repository = payload.repository;
  const repoOwner = repository?.owner?.login || repository?.owner?.name || '';
  const repoName = repository?.name || '';

  if (repoOwner !== OWNER) {
    return json({ ok: true, ignored: true, reason: 'foreign repository' }, 202);
  }

  // Avoid a refresh loop when the profile updater commits generated README/SVG assets.
  if (repoName === PROFILE_REPO) {
    return json({ ok: true, ignored: true, reason: 'profile repository' }, 202);
  }

  // The personal site is intentionally excluded from repository-derived profile metrics.
  if (repoName === OWNER + '.github.io') {
    return json({ ok: true, ignored: true, reason: 'website repository' }, 202);
  }

  const installationId = payload.installation?.id;
  if (!installationId) {
    return json({ ok: false, error: 'missing installation id' }, 400);
  }

  try {
    const token = await installationToken(installationId);
    await dispatchProfileRefresh({
      token,
      event,
      action: payload.action,
      repository: repository.full_name,
      delivery
    });

    return json({
      ok: true,
      dispatched: true,
      event,
      action: payload.action || null,
      repository: repository.full_name,
      delivery
    }, 202);
  } catch (error) {
    console.error(error);
    return json({ ok: false, error: String(error?.message || error) }, 500);
  }
}
