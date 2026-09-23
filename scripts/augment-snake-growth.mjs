import fs from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) {
  throw new Error('Usage: node scripts/augment-snake-growth.mjs <snake.svg> [...]');
}

const keyframeBlocks = source =>
  [...source.matchAll(/@keyframes c[0-9a-z]+\{([0-9.]+)%\{fill:var\(--c[0-9]+\)\}([0-9.]+)%,100%\{fill:var\(--ce\)\}\}/g)]
    .map(match => Number(match[2]))
    .filter(Number.isFinite)
    .sort((a,b) => a-b);

const snakeParts = source =>
  [...source.matchAll(/<rect class="s s([0-9]+)" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" rx="([^"]+)" ry="([^"]+)"\/>/g)]
    .map(match => ({
      index: Number(match[1]),
      x: match[2],
      y: match[3],
      width: match[4],
      height: match[5],
      rx: match[6],
      ry: match[7]
    }))
    .sort((a,b) => a.index-b.index);

for (const file of files) {
  let svg = fs.readFileSync(file, 'utf8');
  const duration = Number(svg.match(/\.s\{[^}]*animation:none linear ([0-9]+)ms infinite/)?.[1] || 0);
  const eaten = keyframeBlocks(svg);
  const parts = snakeParts(svg);

  if (!duration || !eaten.length || !parts.length) {
    throw new Error('Could not derive Platane/snk animation semantics from ' + file);
  }

  const baseLength = parts.length;
  const headFrame = svg.match(/@keyframes s0\{([^}]*\}[^}]*)+\}/)?.[0] || '';
  const percentages = [...headFrame.matchAll(/([0-9]+(?:\.[0-9]+)?)%/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite)
    .sort((a,b) => a-b);
  const deltas = percentages.slice(1).map((value,i) => value-percentages[i]).filter(value => value > .05);
  const stepPct = deltas.length ? Math.min(...deltas) : .5;
  const stepMs = duration * stepPct / 100;
  const tail = parts.at(-1);

  const growthCss = eaten.map((eatPct,index) => {
    const lagSteps = baseLength + index;
    const phaseDelay = -(duration - Math.min(duration - stepMs, lagSteps * stepMs));
    return '.sg' + index + '{animation-name:s0;animation-delay:' + phaseDelay.toFixed(1) + 'ms}';
  }).join('');

  const growthRects = eaten.map((eatPct,index) => {
    const on = Math.min(99.7, eatPct + .02);
    return '<rect class="s sg' + index + '" data-growth-segment="' + (index + 1) +
      '" x="' + tail.x + '" y="' + tail.y + '" width="' + tail.width + '" height="' + tail.height +
      '" rx="' + tail.rx + '" ry="' + tail.ry + '">' +
      '<animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;' +
      (eatPct/100).toFixed(5) + ';' + (on/100).toFixed(5) + ';0.999;1" dur="' +
      duration + 'ms" repeatCount="indefinite"/>' +
      '</rect>';
  }).join('');

  svg = svg.replace(
    '<svg ',
    '<svg data-growth-mode="one-eaten-cell-one-segment" data-growth-segments="' + eaten.length +
      '" data-growth-source="Platane-snk-route" '
  );
  svg = svg.replace('</style>', growthCss + '</style>');
  svg = svg.replace('</svg>', growthRects + '</svg>');

  const dark = /-dark\.svg$/.test(file);
  const palette = dark
    ? '--cb:#24355222;--cs:#8ed8ff;--ce:#0b101b;--c0:#0b101b;--c1:#162a50;--c2:#355f9b;--c3:#5faec4;--c4:#8ed8ff'
    : '--cb:#355f9b18;--cs:#685d9d;--ce:#eef2f7;--c0:#eef2f7;--c1:#d7e4ff;--c2:#9fc2ff;--c3:#6ea6ff;--c4:#685d9d';
  svg = svg
    .replace(/<svg\b([^>]*)>/, (_, attrs) =>
      '<svg' + attrs +
      ' data-snake-art-direction="cosmic-contribution-stream-v1"' +
      ' data-snake-theme="' + (dark ? 'dark' : 'light') + '">'
    )
    .replace(/:root\{[^}]*\}/, ':root{' + palette + '}')
    .replace('</style>',
      '.s{filter:drop-shadow(0 0 1.4px var(--cs))}' +
      '@media (prefers-reduced-motion:reduce){.s,.c,.u{animation-duration:0.001ms!important;animation-iteration-count:1!important}}' +
      '</style>');
  fs.writeFileSync(file, svg);
  console.log(JSON.stringify({
    file,
    duration,
    baseLength,
    eatenCells: eaten.length,
    growthSegments: eaten.length,
    stepPct: Number(stepPct.toFixed(3))
  }));
}
