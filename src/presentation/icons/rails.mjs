import { msg } from '../typography/messages.ts';
import crypto from 'node:crypto';
import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { LOCALES } from '../layout/variants.mjs';
import { PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';
import { labelUnits } from '../typography/measure.ts';
import { esc, fmt, themes, domainTheme, surfaceGradient, text, line, svg } from '../svg/primitives.mjs';
import { nativeArt, railMarkup, semanticLink } from '../readme/markup.mjs';
import { nativeBrandColor, resolveEditorialBrand, socialBrand } from './catalog.mjs';
import { octicon, octiconPaths } from './render.mjs';
import { LANGUAGE_NAVIGATION, navigationGlyph } from './semantics.mjs';

function railGeometry(label, size, rail, symmetric = false) {
  const height = rail.height;
  const labelX = rail.padding + size + rail.gap;
  const endPadding = symmetric ? rail.padding : (rail.endPadding ?? rail.padding);
  const textWidth = labelUnits(label) * rail.fontSize;
  const width = Math.ceil(labelX + textWidth + endPadding);
  return {
    width,
    height,
    labelX,
    textWidth: symmetric ? width - labelX - endPadding : textWidth,
    y: (height - size) / 2,
    baseline: height / 2 + rail.fontSize * 0.35,
  };
}

export function createIdentityRails(I) {
  // Render native artwork in one optical slot; unknown providers retain a generic globe.
  function brandMark(brand, x, y, size, color) {
    if (brand.nativeSvg)
      return brand.nativeSvg.replace(
        /<svg\b[^>]*>/,
        (root) => root.replace(/\s(?:width|height)="[^"]*"/g, '').replace(
        '<svg ',
        '<svg x="' + fmt(x) + '" y="' + fmt(y) + '" width="' + fmt(size) +
          '" height="' + fmt(size) + '" ',
        ),
      );
    if (brand.path)
      return (
        '<g transform="translate(' +
        fmt(x) +
        ' ' +
        fmt(y) +
        ') scale(' +
        size / 24 +
        ')"><path d="' +
        esc(brand.path) +
        '" fill="' +
        color +
        '"/></g>'
      );
    return octicon('globe', x, y, size, color);
  }
  const identityLinks = [
    { label: 'Personal Website', url: I.blog, kind: 'website' },
    { label: 'GitHub', url: I.profileUrl, kind: 'github' },
    { label: 'ORCID', url: I.orcid?.url, kind: 'orcid' },
    ...(I.social || []).map((v) => ({
      ...v,
      kind: 'social',
      label: v.label || socialBrand(v.provider, v.url).label,
    })),
  ].filter((v) => v.url);
  const uniqueLinks = [...new Map(identityLinks.map((v) => [v.url, v])).values()].map((v) => ({
    ...v,
    artwork: resolveEditorialBrand(v.kind, v.url),
  }));
  const linkKey = (v) =>
    'link-' +
    crypto
      .createHash('sha256')
      .update(v.url + '\0' + v.label)
      .digest('hex')
      .slice(0, 16);
  function linkBadge(v, theme) {
    const t = themes[theme],
      { brandGlyphSize: size, brandRail: rail } = PROFILE_NATIVE_LAYOUT,
      { width: w, height: h, labelX, y, baseline } = railGeometry(v.label, size, rail);
    const accent = nativeBrandColor(v.artwork, t, theme);
    let b =
      '<defs>' + surfaceGradient('brand-paper', [accent, t.alt]) + '</defs>' +
      '<rect x=".7" y=".7" width="' +
      (w - 1.4) +
      '" height="' +
      fmt(h - 1.4) +
      '" rx="' +
      rail.radius +
      '" fill="url(#brand-paper)" stroke="' +
      accent +
      '" stroke-width="1.35" stroke-opacity=".72"/>' +
      `<path d="M3 10V8Q3 3 8 3H17M${w-17} ${h-3}h9q5 0 5 -5v-2" fill="none" stroke="${accent}" opacity=".64"/>`;
    b += brandMark(v.artwork, rail.padding, y, size, accent);
    b += text(labelX, baseline, v.label, rail.fontSize, t.ink, { weight: 600 });
    return svg(w, h, v.label, b);
  }
  const identityRail = () => railMarkup(uniqueLinks, (v) =>
    semanticLink(nativeArt(linkKey(v), v.label, null, PROFILE_NATIVE_LAYOUT.brandRail.height), v.url),
  );
  const navKey = (l, id, active = false) => 'nav-' + l + '-' + id + (active ? '-active' : '');
  function navigationBadge(id, label, theme, active = false, language = false) {
    const t = domainTheme(theme, PROFILE_SECTIONS.find((v) => v.id === id)?.domain || id),
      { navigationGlyphSize: size, navigationRail: rail } = PROFILE_NATIVE_LAYOUT,
      { width: w, height: h, labelX, textWidth, y, baseline } = railGeometry(label, size, rail, language);
    const glyph = navigationGlyph(id);
    let b = octicon(glyph, rail.padding, y, size, t.accent);
    // Language labels and their underline share one advance; only spacing
    // is adjusted, leaving glyph shape and font size unchanged.
    b += text(labelX, baseline, label, rail.fontSize, t.ink, {
      weight: active ? 700 : 550,
      ...(language ? { length: textWidth, lengthAdjust: 'spacing' } : {}),
    });
    b += line(language ? labelX : 4, h - 1, language ? labelX + textWidth : w - 4, h - 1,
      t.edge ?? t.accent, active ? 2 : 1.2, active ? 1 : .73);
    return svg(w, h, label, b);
  }
  const navigationPicture = (locale, id, label, href, active = false, language = false) => {
    const { navigationGlyphSize: size, navigationRail: rail } = PROFILE_NATIVE_LAYOUT;
    const width = language ? railGeometry(label, size, rail, true).width : null;
    return semanticLink(nativeArt(navKey(locale, id, active), label, width, rail.height), active ? '' : href);
  };
  const languageRail = (current) =>
    railMarkup(LANGUAGE_NAVIGATION, ({ locale, id, label, href }) =>
      navigationPicture(locale, id, label, href, locale === current, true),
    );
  const navRail = (l) =>
    railMarkup(PROFILE_SECTIONS, (v) => navigationPicture(l, v.id, msg(l, v.message), '#' + v.id));

  function* assets(theme) {
    for (const v of uniqueLinks)
      yield [linkKey(v) + '-' + theme + '.svg', ['link', v.label, v.artwork, theme], () => linkBadge(v, theme)];
    for (const locale of LOCALES)
      for (const section of PROFILE_SECTIONS)
        yield [
          navKey(locale, section.id) + '-' + theme + '.svg',
          ['navigation', section.id, msg(locale, section.message), octiconPaths[navigationGlyph(section.id)], theme],
          () => navigationBadge(section.id, msg(locale, section.message), theme),
        ];
    for (const { locale, id, label } of LANGUAGE_NAVIGATION)
      for (const active of [false, true])
        yield [
          navKey(locale, id, active) + '-' + theme + '.svg',
          ['navigation-language-aligned', id, label, octiconPaths[navigationGlyph(id)], theme, active],
          () => navigationBadge(id, label, theme, active, true),
        ];
  }
  return { identityRail, languageRail, navRail, assets };
}
