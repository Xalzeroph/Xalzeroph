import { finite } from '../core/statistics.ts';
export const archiveSvg = (title, subtitle, row, theme = 'dark') => {
  const dark = theme === 'dark',
    bg = dark ? '#05070d' : '#f8fafc',
    ink = dark ? '#f5f7fb' : '#101522',
    muted = dark ? '#8892a8' : '#596579',
    line = dark ? '#263149' : '#d7deea',
    accent = dark ? '#8aa8ff' : '#3554a5';
  const stars = finite(row?.last?.stars),
    contrib = finite(row?.last?.contributions365),
    repos = finite(row?.last?.repos),
    followers = finite(row?.last?.followers);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" data-profile-archive-poster="true"><rect width="1200" height="630" fill="${bg}"/><g opacity=".7"><ellipse cx="850" cy="300" rx="250" ry="86" fill="none" stroke="${accent}" stroke-width="1"/><ellipse cx="850" cy="300" rx="180" ry="58" fill="none" stroke="${line}" stroke-width="1" stroke-dasharray="3 13"/><circle cx="850" cy="300" r="20" fill="${accent}" opacity=".22"/></g><text x="84" y="90" fill="${muted}" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700" letter-spacing="4">PROFILE TIME MACHINE</text><text x="84" y="178" fill="${ink}" font-family="Georgia,Times New Roman,serif" font-size="58">${title}</text><text x="84" y="222" fill="${muted}" font-family="Arial,Helvetica,sans-serif" font-size="18">${subtitle}</text><g font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="18"><text x="84" y="350" fill="${muted}">STARS</text><text x="84" y="384" fill="${ink}" font-size="34">${stars}</text><text x="260" y="350" fill="${muted}">CONTRIBUTIONS</text><text x="260" y="384" fill="${ink}" font-size="34">${contrib}</text><text x="520" y="350" fill="${muted}">REPOSITORIES</text><text x="520" y="384" fill="${ink}" font-size="34">${repos}</text><text x="84" y="470" fill="${muted}">FOLLOWERS</text><text x="84" y="504" fill="${ink}" font-size="34">${followers}</text></g><line x1="84" y1="560" x2="1116" y2="560" stroke="${line}"/><text x="1116" y="590" text-anchor="end" fill="${muted}" font-family="Arial,Helvetica,sans-serif" font-size="13">generated deterministically from public GitHub state</text></svg>`;
};
