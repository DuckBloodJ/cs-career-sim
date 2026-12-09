import { useState, type ReactNode } from 'react';
import { TEAMS } from '../data';

export type TeamLogoSize = 'xs' | 'sm' | 'md' | 'lg';

export interface TeamLogoProps {
  teamId: string;
  shortName?: string;
  teamName?: string;
  size?: TeamLogoSize;
  /** Optional external image URL; degrades cleanly to shield SVG on load failure without 404 loops. */
  logoUrl?: string;
  decorative?: boolean;
  className?: string;
}

const SIZE_MAP: Record<TeamLogoSize, { px: number; cls: string }> = {
  xs: { px: 16, cls: 'h-4 w-4' },
  sm: { px: 20, cls: 'h-5 w-5' },
  md: { px: 24, cls: 'h-6 w-6' },
  lg: { px: 32, cls: 'h-8 w-8' },
};

interface TeamBrandTheme {
  primary: string;
  secondary: string;
  bg: string;
}

const TEAM_BY_ID = new Map(TEAMS.map((t) => [t.id, t]));

const REGION_FALLBACK_THEME: Record<string, TeamBrandTheme> = {
  EU: { primary: '#5b9bd5', secondary: '#e6ebf1', bg: '#16202b' },
  CIS: { primary: '#d97a4a', secondary: '#f3ede7', bg: '#221a16' },
  APAC: { primary: '#c9a24b', secondary: '#f5efe0', bg: '#211c13' },
  AM: { primary: '#4a9d6b', secondary: '#e6f2eb', bg: '#15221b' },
};

const TEAM_BRAND_THEMES: Record<string, TeamBrandTheme> = {
  vitality: { primary: '#f5c71a', secondary: '#141517', bg: '#1e1b10' },
  faze: { primary: '#e43d30', secondary: '#f4f6f8', bg: '#231314' },
  g2: { primary: '#e53935', secondary: '#eef2f6', bg: '#1e1416' },
  navi: { primary: '#f2c300', secondary: '#121519', bg: '#1f1c0f' },
  astralis: { primary: '#e41e31', secondary: '#f4f6f8', bg: '#231316' },
  fnatic: { primary: '#ff5900', secondary: '#171412', bg: '#241811' },
  nip: { primary: '#b5d334', secondary: '#151910', bg: '#1b2013' },
  mouz: { primary: '#e31837', secondary: '#f4f6f8', bg: '#241317' },
  falcons: { primary: '#2eb872', secondary: '#e6f5ed', bg: '#112119' },
  heroic: { primary: '#d92b3a', secondary: '#f4f6f8', bg: '#221316' },
  spirit: { primary: '#e6ebf1', secondary: '#76b5e8', bg: '#171e26' },
  virtus_pro: { primary: '#f26a1b', secondary: '#ffffff', bg: '#231812' },
  vp_pl: { primary: '#f26a1b', secondary: '#ffffff', bg: '#231812' },
  gambit: { primary: '#d92d38', secondary: '#eef2f6', bg: '#221417' },
  ence: { primary: '#e87722', secondary: '#f4f6f8', bg: '#221a13' },
  big: { primary: '#9db4cc', secondary: '#e6ebf1', bg: '#171d24' },
  the_mongolz: { primary: '#d9a441', secondary: '#18140d', bg: '#211b11' },
  tyloo: { primary: '#df2929', secondary: '#f8d264', bg: '#241313' },
  lynn_vision: { primary: '#49a6e8', secondary: '#e8f4fc', bg: '#131f2a' },
  liquid: { primary: '#3d82c4', secondary: '#edf4fa', bg: '#131d28' },
  furia: { primary: '#d8dee6', secondary: '#12151a', bg: '#181c22' },
  cloud9: { primary: '#2d9ee0', secondary: '#ebf6fc', bg: '#12202b' },
  sk_mibr: { primary: '#3aa86f', secondary: '#e5c95b', bg: '#14201a' },
  complexity: { primary: '#3a78c2', secondary: '#eef3f8', bg: '#141d28' },
  ldlc_envy: { primary: '#3b82c4', secondary: '#e6ebf1', bg: '#141d27' },
  gamerlegion: { primary: '#4c96d7', secondary: '#e6ebf1', bg: '#151e28' },
  aurora: { primary: '#3cb3c6', secondary: '#e6f5f7', bg: '#132125' },
  rare_atom: { primary: '#7c6de0', secondary: '#edeafd', bg: '#1a1728' },
  flyquest: { primary: '#45b36b', secondary: '#eaf7ee', bg: '#132219' },
  pain: { primary: '#d62839', secondary: '#f4f6f8', bg: '#231316' },
};

/**
 * Set of flagship clubs with bespoke geometric vector emblems.
 * All other teams automatically render the team-tinted geometric monogram shield fallback.
 */
export const BESPOKE_EMBLEM_TEAM_IDS: ReadonlySet<string> = new Set([
  'vitality',
  'faze',
  'g2',
  'navi',
  'astralis',
  'fnatic',
  'nip',
  'mouz',
  'falcons',
  'heroic',
  'spirit',
  'virtus_pro',
  'the_mongolz',
  'tyloo',
  'lynn_vision',
  'liquid',
  'furia',
  'cloud9',
  'sk_mibr',
]);

function renderBespokeEmblem(teamId: string, theme: TeamBrandTheme): ReactNode | null {
  switch (teamId) {
    case 'vitality':
      return (
        <>
          <polygon points="16,3.5 26.5,9.5 26.5,22.5 16,28.5 5.5,22.5 5.5,9.5" fill={theme.bg} stroke={theme.primary} strokeWidth="1.6" />
          <path d="M9.5 11.5L16 23L22.5 11.5H19L16 17.5L13 11.5H9.5Z" fill={theme.primary} />
          <rect x="13" y="8.5" width="6" height="1.8" fill={theme.primary} />
        </>
      );
    case 'faze':
      return (
        <>
          <rect x="2" y="2" width="28" height="28" fill={theme.bg} stroke={theme.primary} strokeWidth="1.4" />
          <polygon points="6,10 26,10 23.5,14 14.5,14 12.5,17 20.5,17 18.2,20.5 10.2,20.5 7.5,24.5 4.8,24.5 10.5,14 6,14" fill={theme.primary} />
        </>
      );
    case 'g2':
      return (
        <>
          <polygon points="16,3 27,8.5 25,22.5 16,29 7,22.5 5,8.5" fill={theme.bg} stroke={theme.primary} strokeWidth="1.5" />
          <path d="M10 11H22L19.5 15H12.5L10 11Z" fill={theme.secondary} />
          <polygon points="11,17.5 15,19.5 11,21.5" fill={theme.primary} />
          <polygon points="21,17.5 17,19.5 21,21.5" fill={theme.primary} />
          <rect x="13" y="23" width="6" height="2" fill={theme.secondary} />
        </>
      );
    case 'navi':
      return (
        <>
          <polygon points="4,24 10,6 28,6 22,24" fill={theme.primary} />
          <path d="M11 21L14.5 10.5H17.2L18.8 16.2L20.8 10.5H23.2L19.8 21H17.2L15.6 15.2L13.5 21H11Z" fill={theme.secondary} />
        </>
      );
    case 'astralis':
      return (
        <>
          <rect x="2" y="2" width="28" height="28" fill={theme.bg} stroke={theme.primary} strokeWidth="1.4" />
          <polygon points="16,5 18.9,13.2 27.5,13.2 20.5,18.2 23.2,26.5 16,21.4 8.8,26.5 11.5,18.2 4.5,13.2 13.1,13.2" fill={theme.primary} />
        </>
      );
    case 'fnatic':
      return (
        <>
          <rect x="2" y="2" width="28" height="28" fill={theme.bg} stroke={theme.primary} strokeWidth="1.4" />
          <path d="M6.5 11.5H25.5L23.5 15H17.2V23.5H13.4V15H8.5L6.5 11.5Z" fill={theme.primary} />
          <path d="M8.5 18.5H12V23.5H8.5V18.5ZM20 18.5H23.5V23.5H20V18.5Z" fill={theme.primary} />
        </>
      );
    case 'nip':
      return (
        <>
          <polygon points="16,3 27,16 16,29 5,16" fill={theme.bg} stroke={theme.primary} strokeWidth="1.5" />
          <polygon points="16,7.5 19,13 24.5,16 19,19 16,24.5 13,19 7.5,16 13,13" fill={theme.primary} />
          <circle cx="16" cy="16" r="2.2" fill={theme.secondary} />
        </>
      );
    case 'mouz':
      return (
        <>
          <polygon points="16,3 27.5,9 24.5,24 16,29 7.5,24 4.5,9" fill={theme.primary} />
          <path d="M9.5 21V11.5L16 16.8L22.5 11.5V21H19.4V16.8L16 19.6L12.6 16.8V21H9.5Z" fill={theme.secondary} />
        </>
      );
    case 'falcons':
      return (
        <>
          <polygon points="16,3 27,8.5 24,23.5 16,29 8,23.5 5,8.5" fill={theme.bg} stroke={theme.primary} strokeWidth="1.5" />
          <path d="M8.5 12L16 9L23.5 12L19.5 16.5H22L16 24L10 16.5H12.5L8.5 12Z" fill={theme.primary} />
        </>
      );
    case 'heroic':
      return (
        <>
          <polygon points="16,3 26.5,8 25,22 16,29 7,22 5.5,8" fill={theme.bg} stroke={theme.primary} strokeWidth="1.5" />
          <path d="M10.5 9.5H14V14.5H18V9.5H21.5V22.5H18V17.5H14V22.5H10.5V9.5Z" fill={theme.primary} />
        </>
      );
    case 'spirit':
      return (
        <>
          <rect x="2" y="2" width="28" height="28" fill={theme.bg} stroke={theme.primary} strokeWidth="1.4" />
          <path d="M7.5 11L16 6.5L24.5 11L19.5 15.5L23.5 21L16 25.5L8.5 21L12.5 15.5L7.5 11Z" fill="none" stroke={theme.primary} strokeWidth="1.9" />
          <polygon points="16,11.5 19.5,16 16,20.5 12.5,16" fill={theme.secondary} />
        </>
      );
    case 'virtus_pro':
      return (
        <>
          <polygon points="16,3 27,9 24.5,23.5 16,29 7.5,23.5 5,9" fill={theme.primary} />
          <path d="M9.5 11.5H13L16 19.5L19 11.5H22.5L17.6 23.5H14.4L9.5 11.5Z" fill={theme.secondary} />
        </>
      );
    case 'the_mongolz':
      return (
        <>
          <polygon points="16,3 27.5,16 16,29 4.5,16" fill={theme.bg} stroke={theme.primary} strokeWidth="1.6" />
          <polygon points="16,8 22.5,16 16,24 9.5,16" fill={theme.primary} />
          <rect x="14.6" y="12" width="2.8" height="8" fill={theme.secondary} />
        </>
      );
    case 'tyloo':
      return (
        <>
          <polygon points="16,3 27,9 24.5,23 16,29 7.5,23 5,9" fill={theme.bg} stroke={theme.primary} strokeWidth="1.6" />
          <path d="M9.5 11H22.5V14.2H17.8V23H14.2V14.2H9.5V11Z" fill={theme.primary} />
          <path d="M12.5 8.2L16 6.2L19.5 8.2" stroke={theme.secondary} strokeWidth="1.4" />
        </>
      );
    case 'lynn_vision':
      return (
        <>
          <rect x="2" y="2" width="28" height="28" fill={theme.bg} stroke={theme.primary} strokeWidth="1.4" />
          <path d="M8.5 9.5H12V19.5H16.5V22.5H8.5V9.5Z" fill={theme.primary} />
          <path d="M15 9.5H18.4L20.5 17L22.6 9.5H25.5L22 22.5H18.8L15 9.5Z" fill={theme.secondary} />
        </>
      );
    case 'liquid':
      return (
        <>
          <polygon points="16,3 27,8.5 25,22.5 16,29 7,22.5 5,8.5" fill={theme.primary} />
          <path d="M11 22V13.5L15.5 9.5H21L18.5 13H21.5L17.5 16.5H20.5L15 22H11Z" fill={theme.secondary} />
        </>
      );
    case 'furia':
      return (
        <>
          <polygon points="16,3.5 27.5,25.5 4.5,25.5" fill={theme.bg} stroke={theme.primary} strokeWidth="1.6" />
          <path d="M11.5 22L14 14M16 22V12M20.5 22L18 14" stroke={theme.primary} strokeWidth="2.1" />
        </>
      );
    case 'cloud9':
      return (
        <>
          <rect x="2" y="2" width="28" height="28" fill={theme.bg} stroke={theme.primary} strokeWidth="1.4" />
          <circle cx="12" cy="17.5" r="4.2" fill="none" stroke={theme.primary} strokeWidth="2.1" />
          <circle cx="20" cy="17.5" r="4.2" fill="none" stroke={theme.primary} strokeWidth="2.1" />
          <circle cx="16" cy="12" r="4.2" fill="none" stroke={theme.primary} strokeWidth="2.1" />
        </>
      );
    case 'sk_mibr':
      return (
        <>
          <polygon points="16,3 27,8.5 25,22.5 16,29 7,22.5 5,8.5" fill={theme.bg} stroke={theme.primary} strokeWidth="1.5" />
          <path d="M9.5 12H22.5M9.5 16H22.5M9.5 20H22.5" stroke={theme.primary} strokeWidth="2.2" />
          <polygon points="16,8 19.5,12 16,16 12.5,12" fill={theme.secondary} />
        </>
      );
    default:
      return null;
  }
}

function resolveTeamTheme(teamId: string): TeamBrandTheme {
  const direct = TEAM_BRAND_THEMES[teamId];
  if (direct) return direct;
  const team = TEAM_BY_ID.get(teamId);
  if (team) {
    return REGION_FALLBACK_THEME[team.region] ?? REGION_FALLBACK_THEME.EU!;
  }
  return REGION_FALLBACK_THEME.EU!;
}

/**
 * Esports team crest primitive: renders a bespoke vector emblem for flagship clubs, or degrades
 * cleanly to a team-tinted minimalist geometric shield with centered shortName monogram.
 * Zero 404 network requests; optional `logoUrl` degrades to the shield automatically on error.
 */
export function TeamLogo({
  teamId,
  shortName,
  teamName,
  size = 'sm',
  logoUrl,
  decorative = true,
  className = '',
}: TeamLogoProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const dim = SIZE_MAP[size];
  const team = TEAM_BY_ID.get(teamId);
  const resolvedShort = (shortName ?? team?.shortName ?? teamId.slice(0, 3)).toUpperCase().slice(0, 4);
  const resolvedName = teamName ?? team?.name ?? resolvedShort;
  const theme = resolveTeamTheme(teamId);

  if (logoUrl && failedUrl !== logoUrl) {
    return (
      <img
        src={logoUrl}
        width={dim.px}
        height={dim.px}
        alt={decorative ? '' : `${resolvedName} 队标`}
        aria-hidden={decorative ? 'true' : undefined}
        data-team-logo={teamId}
        data-logo-mode="image"
        onError={() => setFailedUrl(logoUrl)}
        className={`inline-block shrink-0 object-contain align-middle ${dim.cls} ${className}`.trim()}
      />
    );
  }

  const bespoke = renderBespokeEmblem(teamId, theme);
  const mode = bespoke ? 'emblem' : 'shield';
  const fontSize = resolvedShort.length <= 2 ? 10 : resolvedShort.length === 3 ? 8.2 : 6.8;

  return (
    <svg
      width={dim.px}
      height={dim.px}
      viewBox="0 0 32 32"
      fill="none"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : `${resolvedName} 队标`}
      aria-hidden={decorative ? 'true' : undefined}
      data-team-logo={teamId}
      data-logo-mode={mode}
      className={`inline-block shrink-0 align-middle ${dim.cls} ${className}`.trim()}
    >
      {!decorative ? <title>{resolvedName}</title> : null}
      {bespoke ? (
        bespoke
      ) : (
        /* Minimalist geometric shield fallback with team primary color & monogram */
        <>
          <path
            d="M16 2.8L27.2 7.2V16.6C27.2 22.8 22.4 27.1 16 29.5C9.6 27.1 4.8 22.8 4.8 16.6V7.2L16 2.8Z"
            fill={theme.bg}
            stroke={theme.primary}
            strokeWidth="1.6"
            strokeLinejoin="miter"
          />
          <path d="M6.4 9.5H25.6" stroke={theme.primary} strokeWidth="1" opacity="0.45" />
          <text
            x="16"
            y="19.6"
            textAnchor="middle"
            fill={theme.secondary}
            fontSize={fontSize}
            fontWeight="700"
            fontFamily="ui-monospace, Menlo, Consolas, monospace"
          >
            {resolvedShort}
          </text>
        </>
      )}
    </svg>
  );
}
