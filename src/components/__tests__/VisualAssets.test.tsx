import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COUNTRIES, TEAMS } from '../../data';
import { EMOJI_PATTERN } from '../../engine';
import { CountryFlag, SUPPORTED_FLAG_CODES } from '../CountryFlag';
import { PlayerSilhouette } from '../PlayerSilhouette';
import { BESPOKE_EMBLEM_TEAM_IDS, TeamLogo } from '../TeamLogo';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

describe('Visual identity primitives: CountryFlag, PlayerSilhouette, and TeamLogo', () => {
  it('renders crisp 4:3 inline SVG flags for all 35 regions.json countries + EU and falls back safely on unknown codes', () => {
    const allCodes = [...COUNTRIES.map((c) => c.code), 'EU'];
    expect(allCodes).toHaveLength(36);

    for (const code of allCodes) {
      expect(SUPPORTED_FLAG_CODES.has(code)).toBe(true);
      const html = renderToStaticMarkup(<CountryFlag code={code} size="sm" />);
      expect(html).toContain('viewBox="0 0 24 18"');
      expect(html).toContain(`data-country-flag="${code}"`);
      expect(html).not.toContain('<img');
      expect(html).not.toContain('<text');
      expect(EMOJI_PATTERN.test(html)).toBe(false);
    }

    // Unknown country code degrades cleanly to a monochrome SVG code plate without crashing or 404
    const fallbackHtml = renderToStaticMarkup(<CountryFlag code="ZZ" size="xs" />);
    expect(fallbackHtml).toContain('data-country-flag="ZZ"');
    expect(fallbackHtml).toContain('>ZZ<');
    expect(fallbackHtml).not.toContain('<img');
  });

  it('renders both slate and gold PlayerSilhouette upper-torso headset SVGs with zero img tags', () => {
    const slateHtml = renderToStaticMarkup(<PlayerSilhouette variant="slate" size={52} />);
    expect(slateHtml).toContain('data-testid="player-silhouette"');
    expect(slateHtml).toContain('data-silhouette-variant="slate"');
    expect(slateHtml).toContain('viewBox="0 0 96 96"');
    expect(slateHtml).not.toContain('<img');

    const goldHtml = renderToStaticMarkup(<PlayerSilhouette variant="gold" size={76} />);
    expect(goldHtml).toContain('data-silhouette-variant="gold"');
    expect(goldHtml).toContain('#e5c97b');
    expect(goldHtml).not.toContain('<img');
  });

  it('renders bespoke vector emblems for flagship clubs and automatic geometric shield fallbacks for every other/unknown team with zero 404 imgs', () => {
    // Every team in teams.json renders cleanly as inline SVG (zero external <img> 404 risk)
    for (const team of TEAMS) {
      const html = renderToStaticMarkup(
        <TeamLogo teamId={team.id} shortName={team.shortName} teamName={team.name} size="sm" />,
      );
      const expectedMode = BESPOKE_EMBLEM_TEAM_IDS.has(team.id) ? 'emblem' : 'shield';
      expect(html).toContain(`data-team-logo="${team.id}"`);
      expect(html).toContain(`data-logo-mode="${expectedMode}"`);
      expect(html).not.toContain('<img');
      if (expectedMode === 'shield') {
        expect(html).toContain(`>${team.shortName.toUpperCase().slice(0, 4)}<`);
      }
    }

    // Unknown future team ID degrades cleanly to monogram shield without throwing
    const unknownHtml = renderToStaticMarkup(
      <TeamLogo teamId="future_org_99" shortName="FORG" teamName="Future Org" size="md" />,
    );
    expect(unknownHtml).toContain('data-team-logo="future_org_99"');
    expect(unknownHtml).toContain('data-logo-mode="shield"');
    expect(unknownHtml).toContain('>FORG<');
    expect(unknownHtml).not.toContain('<img');
  });

  it('enforces DESIGN.md zero-Emoji and zero-em-dash redlines in visual primitive source files', () => {
    const files = [
      join(__dirname, '..', 'CountryFlag.tsx'),
      join(__dirname, '..', 'PlayerSilhouette.tsx'),
      join(__dirname, '..', 'TeamLogo.tsx'),
    ];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(EMOJI_PATTERN.test(content)).toBe(false);
      expect(content).not.toContain('—');
    }
  });
});
