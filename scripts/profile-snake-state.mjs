import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const mode = process.argv[2] || 'plan';
const dataPath = 'profile-data.json';
const statePath = 'data/profile/snake-calendar.sha256';
const snakeAssets = [
  'assets/github-contribution-grid-snake.svg',
  'assets/github-contribution-grid-snake-dark.svg',
];

const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const current = data.contributions?.current;
if (!current || !Array.isArray(current.days)) {
  throw new Error('profile-data.json does not contain contributions.current.days');
}

const payload = {
  login: data.identity?.login || data.identity?.username || '',
  from: current.from || '',
  to: current.to || '',
  days: current.days,
};

const hash = crypto
  .createHash('sha256')
  .update(JSON.stringify(payload))
  .digest('hex');

const recorded = fs.existsSync(statePath)
  ? fs.readFileSync(statePath, 'utf8').trim()
  : '';
const assetsPresent = snakeAssets.every(file => fs.existsSync(file) && fs.statSync(file).size > 0);
const needsUpdate = recorded !== hash || !assetsPresent;

if (mode === 'plan') {
  process.stdout.write('needs_update=' + (needsUpdate ? 'true' : 'false') + '\n');
  process.stdout.write('calendar_hash=' + hash + '\n');
} else if (mode === 'record') {
  if (!assetsPresent) {
    throw new Error('cannot record snake state before both snake assets exist');
  }
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, hash + '\n');
  console.log('recorded snake calendar hash ' + hash);
} else if (mode === 'validate') {
  if (!assetsPresent) {
    throw new Error('contribution snake assets are missing');
  }
  if (!recorded) {
    throw new Error('contribution snake calendar hash is missing');
  }
  if (recorded !== hash) {
    throw new Error('contribution snake is stale for the current profile calendar');
  }
  console.log('contribution snake calendar hash is current');
} else {
  throw new Error('usage: node scripts/profile-snake-state.mjs [plan|record|validate]');
}
