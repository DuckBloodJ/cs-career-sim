export type PlayerSilhouetteVariant = 'slate' | 'gold';

export interface PlayerSilhouetteProps {
  variant?: PlayerSilhouetteVariant;
  size?: number;
  label?: string;
  decorative?: boolean;
  className?: string;
}

const PALETTE: Record<
  PlayerSilhouetteVariant,
  {
    bg: string;
    grid: string;
    silhouette: string;
    headset: string;
    rim: string;
    accent: string;
    border: string;
  }
> = {
  slate: {
    bg: '#12161b',
    grid: 'rgba(154, 167, 181, 0.08)',
    silhouette: '#090c10',
    headset: '#1d2530',
    rim: '#3a4656',
    accent: '#6ca6d9',
    border: '#3a4656',
  },
  gold: {
    bg: '#0f0e0b',
    grid: 'rgba(201, 162, 75, 0.1)',
    silhouette: '#070708',
    headset: '#1d1810',
    rim: '#8b6f32',
    accent: '#e5c97b',
    border: 'rgba(201, 162, 75, 0.45)',
  },
};

/**
 * Minimalist upper-torso esports pro silhouette with studio monitoring headset and boom mic.
 * Pure inline geometric SVG: zero external images, crisp at any DPR and inside PNG exports.
 */
export function PlayerSilhouette({
  variant = 'slate',
  size = 56,
  label = '职业选手剪影',
  decorative = true,
  className = '',
}: PlayerSilhouetteProps) {
  const c = PALETTE[variant];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? 'true' : undefined}
      data-testid="player-silhouette"
      data-silhouette-variant={variant}
      className={`block shrink-0 ${className}`.trim()}
    >
      {/* Tactical matte backdrop + subtle crosshair grid */}
      <rect width="96" height="96" fill={c.bg} />
      <path d="M48 4V92M4 48H92" stroke={c.grid} strokeWidth="1" />
      <path d="M8 14V8H14M82 8H88V14M8 82V88H14M82 88H88V82" stroke={c.rim} strokeWidth="1.2" />

      {/* Over-ear headset headband arch */}
      <path
        d="M27 42C27 25.5 36.2 16 48 16C59.8 16 69 25.5 69 42"
        stroke={c.headset}
        strokeWidth="5.5"
        strokeLinecap="square"
      />
      <path
        d="M27 42C27 25.5 36.2 16 48 16C59.8 16 69 25.5 69 42"
        stroke={c.rim}
        strokeWidth="1.25"
        strokeLinecap="square"
      />

      {/* Broad esports jersey shoulders & upper chest silhouette */}
      <path
        d="M12 96L17 77C19 70.5 25.5 66.5 35 64.5L40 62.8V56.5H56V62.8L61 64.5C70.5 66.5 77 70.5 79 77L84 96H12Z"
        fill={c.silhouette}
        stroke={c.rim}
        strokeWidth="1.4"
        strokeLinejoin="miter"
      />
      {/* Jersey geometric V-collar & shoulder seam lines */}
      <path d="M37 64.2L48 73.5L59 64.2" stroke={c.accent} strokeWidth="1.2" opacity="0.7" />
      <path d="M23 73L28 96M73 73L68 96" stroke={c.rim} strokeWidth="1" opacity="0.55" />

      {/* Head silhouette */}
      <path
        d="M34 38C34 28.5 39.8 22.5 48 22.5C56.2 22.5 62 28.5 62 38V44.5C62 52.8 55.8 58.8 48 58.8C40.2 58.8 34 52.8 34 44.5V38Z"
        fill={c.silhouette}
        stroke={c.rim}
        strokeWidth="1.4"
      />

      {/* Left & Right closed-back monitoring earcups */}
      <rect
        x="24.5"
        y="35"
        width="8.5"
        height="16.5"
        fill={c.headset}
        stroke={c.rim}
        strokeWidth="1.3"
      />
      <rect x="26.5" y="38.5" width="2" height="9.5" fill={c.accent} opacity="0.85" />
      <rect
        x="63"
        y="35"
        width="8.5"
        height="16.5"
        fill={c.headset}
        stroke={c.rim}
        strokeWidth="1.3"
      />
      <rect x="67.5" y="38.5" width="2" height="9.5" fill={c.accent} opacity="0.85" />

      {/* Boom microphone extending from left earcup */}
      <path
        d="M28.5 50.5L32.5 57.5L43.5 56"
        stroke={c.rim}
        strokeWidth="1.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <rect x="42.5" y="54.6" width="3.8" height="2.6" fill={c.accent} />

      {/* Outer sharp 1px architectural frame */}
      <rect x="0.5" y="0.5" width="95" height="95" stroke={c.border} strokeWidth="1" />
    </svg>
  );
}
