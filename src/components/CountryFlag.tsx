import type { ReactNode } from 'react';
import { COUNTRIES } from '../data';

export type CountryFlagSize = 'xs' | 'sm' | 'md';

export interface CountryFlagProps {
  code: string;
  size?: CountryFlagSize;
  label?: string;
  decorative?: boolean;
  className?: string;
}

const SIZE_DIMENSIONS: Record<CountryFlagSize, { width: number; height: number; cls: string }> = {
  xs: { width: 16, height: 12, cls: 'h-3 w-4' },
  sm: { width: 20, height: 15, cls: 'h-[15px] w-5' },
  md: { width: 24, height: 18, cls: 'h-[18px] w-6' },
};

const COUNTRY_NAME_BY_CODE = new Map<string, string>([
  ...COUNTRIES.map((c) => [c.code, c.name] as const),
  ['EU', '欧洲国际纵队'],
]);

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function renderMiniUnionJack(): ReactNode {
  return (
    <g>
      <rect x="0" y="0" width="12" height="9" fill="#012169" />
      <path d="M0 0L12 9M12 0L0 9" stroke="#ffffff" strokeWidth="1.6" />
      <path d="M0 0L12 9M12 0L0 9" stroke="#c8102e" strokeWidth="0.8" />
      <path d="M6 0V9M0 4.5H12" stroke="#ffffff" strokeWidth="2.4" />
      <path d="M6 0V9M0 4.5H12" stroke="#c8102e" strokeWidth="1.3" />
    </g>
  );
}

const EU_STAR_CENTERS = Array.from({ length: 12 }, (_, idx) => {
  const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / 12;
  return {
    cx: 12 + 5.6 * Math.cos(angle),
    cy: 9 + 5.6 * Math.sin(angle),
  };
});

/**
 * Built-in 4:3 (24x18) vector flag catalog covering all 35 regions.json countries plus EU.
 * Uses pure inline SVG geometry (no clipPath IDs, zero network requests, crisp PNG export).
 */
export const SUPPORTED_FLAG_CODES: ReadonlySet<string> = new Set([
  'DK',
  'SE',
  'FR',
  'PL',
  'DE',
  'FI',
  'NO',
  'CZ',
  'SK',
  'TR',
  'IL',
  'NL',
  'BA',
  'RS',
  'BG',
  'RO',
  'GB',
  'EE',
  'LV',
  'UA',
  'RU',
  'KZ',
  'BY',
  'CN',
  'MN',
  'AU',
  'NZ',
  'ID',
  'IN',
  'US',
  'CA',
  'BR',
  'AR',
  'CL',
  'UY',
  'EU',
]);

function renderFlagArtwork(code: string): ReactNode {
  switch (code) {
    case 'DK':
      return (
        <>
          <rect width="24" height="18" fill="#c8102e" />
          <rect x="7.5" y="0" width="2.6" height="18" fill="#ffffff" />
          <rect x="0" y="7.7" width="24" height="2.6" fill="#ffffff" />
        </>
      );
    case 'SE':
      return (
        <>
          <rect width="24" height="18" fill="#006aa7" />
          <rect x="7.5" y="0" width="3" height="18" fill="#fecc02" />
          <rect x="0" y="7.5" width="24" height="3" fill="#fecc02" />
        </>
      );
    case 'FR':
      return (
        <>
          <rect x="0" y="0" width="8" height="18" fill="#002395" />
          <rect x="8" y="0" width="8" height="18" fill="#ffffff" />
          <rect x="16" y="0" width="8" height="18" fill="#ed2939" />
        </>
      );
    case 'PL':
      return (
        <>
          <rect x="0" y="0" width="24" height="9" fill="#ffffff" />
          <rect x="0" y="9" width="24" height="9" fill="#dc143c" />
        </>
      );
    case 'DE':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#151515" />
          <rect x="0" y="6" width="24" height="6" fill="#dd0000" />
          <rect x="0" y="12" width="24" height="6" fill="#ffce00" />
        </>
      );
    case 'FI':
      return (
        <>
          <rect width="24" height="18" fill="#ffffff" />
          <rect x="7" y="0" width="3.6" height="18" fill="#003580" />
          <rect x="0" y="7.2" width="24" height="3.6" fill="#003580" />
        </>
      );
    case 'NO':
      return (
        <>
          <rect width="24" height="18" fill="#ba0c2f" />
          <rect x="6.5" y="0" width="4.4" height="18" fill="#ffffff" />
          <rect x="0" y="6.8" width="24" height="4.4" fill="#ffffff" />
          <rect x="7.6" y="0" width="2.2" height="18" fill="#00205b" />
          <rect x="0" y="7.9" width="24" height="2.2" fill="#00205b" />
        </>
      );
    case 'CZ':
      return (
        <>
          <rect x="0" y="0" width="24" height="9" fill="#ffffff" />
          <rect x="0" y="9" width="24" height="9" fill="#d7141a" />
          <polygon points="0,0 11.5,9 0,18" fill="#11457e" />
        </>
      );
    case 'SK':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#ffffff" />
          <rect x="0" y="6" width="24" height="6" fill="#0b4ea2" />
          <rect x="0" y="12" width="24" height="6" fill="#ee1c25" />
          <path d="M5 4.8H9.8V9.8C9.8 11.6 7.4 12.8 7.4 12.8C7.4 12.8 5 11.6 5 9.8V4.8Z" fill="#ee1c25" stroke="#ffffff" strokeWidth="0.6" />
          <path d="M7.4 6V10.6M6.1 7.2H8.7M5.9 8.7H8.9" stroke="#ffffff" strokeWidth="0.7" />
        </>
      );
    case 'TR':
      return (
        <>
          <rect width="24" height="18" fill="#e30a17" />
          <circle cx="9.6" cy="9" r="4.3" fill="#ffffff" />
          <circle cx="10.8" cy="9" r="3.45" fill="#e30a17" />
          <polygon points={starPoints(15.6, 9, 2.0, 0.8)} fill="#ffffff" />
        </>
      );
    case 'IL':
      return (
        <>
          <rect width="24" height="18" fill="#ffffff" />
          <rect x="0" y="2" width="24" height="2.3" fill="#0038b8" />
          <rect x="0" y="13.7" width="24" height="2.3" fill="#0038b8" />
          <polygon points="12,5.6 15,10.8 9,10.8" fill="none" stroke="#0038b8" strokeWidth="0.9" />
          <polygon points="12,12.4 15,7.2 9,7.2" fill="none" stroke="#0038b8" strokeWidth="0.9" />
        </>
      );
    case 'NL':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#ae1c28" />
          <rect x="0" y="6" width="24" height="6" fill="#ffffff" />
          <rect x="0" y="12" width="24" height="6" fill="#21468b" />
        </>
      );
    case 'BA':
      return (
        <>
          <rect width="24" height="18" fill="#002395" />
          <polygon points="6.2,0 18.8,0 18.8,18" fill="#fecb00" />
          <circle cx="5.2" cy="2.2" r="0.9" fill="#ffffff" />
          <circle cx="7.4" cy="5.4" r="0.9" fill="#ffffff" />
          <circle cx="9.6" cy="8.6" r="0.9" fill="#ffffff" />
          <circle cx="11.8" cy="11.8" r="0.9" fill="#ffffff" />
          <circle cx="14.0" cy="15.0" r="0.9" fill="#ffffff" />
        </>
      );
    case 'RS':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#c6363c" />
          <rect x="0" y="6" width="24" height="6" fill="#0c4076" />
          <rect x="0" y="12" width="24" height="6" fill="#ffffff" />
          <rect x="5.4" y="5.4" width="4.2" height="6.4" fill="#c6363c" stroke="#edb92e" strokeWidth="0.7" />
          <path d="M6.4 7.3H8.6M7.5 6.4V10.6" stroke="#ffffff" strokeWidth="0.7" />
        </>
      );
    case 'BG':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#ffffff" />
          <rect x="0" y="6" width="24" height="6" fill="#00966e" />
          <rect x="0" y="12" width="24" height="6" fill="#d62612" />
        </>
      );
    case 'RO':
      return (
        <>
          <rect x="0" y="0" width="8" height="18" fill="#002b7f" />
          <rect x="8" y="0" width="8" height="18" fill="#fcd116" />
          <rect x="16" y="0" width="8" height="18" fill="#ce1126" />
        </>
      );
    case 'GB':
      return (
        <>
          <rect width="24" height="18" fill="#012169" />
          <path d="M0 0L24 18M24 0L0 18" stroke="#ffffff" strokeWidth="3.2" />
          <path d="M0 0L24 18M24 0L0 18" stroke="#c8102e" strokeWidth="1.5" />
          <path d="M12 0V18M0 9H24" stroke="#ffffff" strokeWidth="5" />
          <path d="M12 0V18M0 9H24" stroke="#c8102e" strokeWidth="2.8" />
        </>
      );
    case 'EE':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#0072ce" />
          <rect x="0" y="6" width="24" height="6" fill="#141414" />
          <rect x="0" y="12" width="24" height="6" fill="#ffffff" />
        </>
      );
    case 'LV':
      return (
        <>
          <rect x="0" y="0" width="24" height="7.2" fill="#9e3039" />
          <rect x="0" y="7.2" width="24" height="3.6" fill="#ffffff" />
          <rect x="0" y="10.8" width="24" height="7.2" fill="#9e3039" />
        </>
      );
    case 'UA':
      return (
        <>
          <rect x="0" y="0" width="24" height="9" fill="#0057b7" />
          <rect x="0" y="9" width="24" height="9" fill="#ffd700" />
        </>
      );
    case 'RU':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#ffffff" />
          <rect x="0" y="6" width="24" height="6" fill="#0039a6" />
          <rect x="0" y="12" width="24" height="6" fill="#d52b1e" />
        </>
      );
    case 'KZ':
      return (
        <>
          <rect width="24" height="18" fill="#00afca" />
          <rect x="1.8" y="1.5" width="1.4" height="15" fill="#fec50c" />
          <circle cx="13" cy="8.4" r="2.7" fill="#fec50c" />
          <path d="M8.6 12.2Q13 14.6 17.4 12.2" fill="none" stroke="#fec50c" strokeWidth="1.2" />
        </>
      );
    case 'BY':
      return (
        <>
          <rect x="0" y="0" width="24" height="12" fill="#d22730" />
          <rect x="0" y="12" width="24" height="6" fill="#007a3d" />
          <rect x="0" y="0" width="3.8" height="18" fill="#ffffff" />
          <path d="M1.9 1.5L3 3.5L1.9 5.5L0.8 3.5ZM1.9 7L3 9L1.9 11L0.8 9ZM1.9 12.5L3 14.5L1.9 16.5L0.8 14.5Z" fill="#d22730" />
        </>
      );
    case 'CN':
      return (
        <>
          <rect width="24" height="18" fill="#de2910" />
          <polygon points={starPoints(4.8, 4.8, 2.3, 0.9)} fill="#ffde00" />
          <polygon points={starPoints(9.0, 2.2, 0.85, 0.35)} fill="#ffde00" />
          <polygon points={starPoints(10.5, 4.0, 0.85, 0.35)} fill="#ffde00" />
          <polygon points={starPoints(10.5, 6.4, 0.85, 0.35)} fill="#ffde00" />
          <polygon points={starPoints(9.0, 8.2, 0.85, 0.35)} fill="#ffde00" />
        </>
      );
    case 'MN':
      return (
        <>
          <rect x="0" y="0" width="8" height="18" fill="#c4272f" />
          <rect x="8" y="0" width="8" height="18" fill="#015197" />
          <rect x="16" y="0" width="8" height="18" fill="#c4272f" />
          <rect x="2.6" y="4.5" width="2.8" height="9" fill="#f9cf02" />
          <circle cx="4" cy="9" r="1.1" fill="#c4272f" />
        </>
      );
    case 'AU':
      return (
        <>
          <rect width="24" height="18" fill="#00008b" />
          {renderMiniUnionJack()}
          <polygon points={starPoints(6, 13.6, 1.9, 0.8)} fill="#ffffff" />
          <circle cx="17.5" cy="4.2" r="0.9" fill="#ffffff" />
          <circle cx="20.4" cy="7.6" r="0.9" fill="#ffffff" />
          <circle cx="15.4" cy="8.4" r="0.9" fill="#ffffff" />
          <circle cx="17.8" cy="13.8" r="1.0" fill="#ffffff" />
          <circle cx="19.3" cy="10.7" r="0.6" fill="#ffffff" />
        </>
      );
    case 'NZ':
      return (
        <>
          <rect width="24" height="18" fill="#00247d" />
          {renderMiniUnionJack()}
          <circle cx="17.8" cy="4.2" r="1.15" fill="#ffffff" />
          <circle cx="17.8" cy="4.2" r="0.7" fill="#cc142b" />
          <circle cx="20.5" cy="7.8" r="1.15" fill="#ffffff" />
          <circle cx="20.5" cy="7.8" r="0.7" fill="#cc142b" />
          <circle cx="15.3" cy="8.4" r="1.15" fill="#ffffff" />
          <circle cx="15.3" cy="8.4" r="0.7" fill="#cc142b" />
          <circle cx="17.8" cy="13.8" r="1.3" fill="#ffffff" />
          <circle cx="17.8" cy="13.8" r="0.8" fill="#cc142b" />
        </>
      );
    case 'ID':
      return (
        <>
          <rect x="0" y="0" width="24" height="9" fill="#ce1126" />
          <rect x="0" y="9" width="24" height="9" fill="#ffffff" />
        </>
      );
    case 'IN':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#ff9933" />
          <rect x="0" y="6" width="24" height="6" fill="#ffffff" />
          <rect x="0" y="12" width="24" height="6" fill="#138808" />
          <circle cx="12" cy="9" r="2.1" fill="none" stroke="#000080" strokeWidth="0.75" />
          <circle cx="12" cy="9" r="0.5" fill="#000080" />
        </>
      );
    case 'US':
      return (
        <>
          <rect width="24" height="18" fill="#ffffff" />
          <rect x="0" y="0" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="2.8" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="5.6" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="8.4" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="11.2" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="14.0" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="16.5" width="24" height="1.5" fill="#b22234" />
          <rect x="0" y="0" width="10.8" height="9.9" fill="#3c3b6e" />
          <circle cx="2.2" cy="2.2" r="0.65" fill="#ffffff" />
          <circle cx="5.4" cy="2.2" r="0.65" fill="#ffffff" />
          <circle cx="8.6" cy="2.2" r="0.65" fill="#ffffff" />
          <circle cx="3.8" cy="4.9" r="0.65" fill="#ffffff" />
          <circle cx="7.0" cy="4.9" r="0.65" fill="#ffffff" />
          <circle cx="2.2" cy="7.6" r="0.65" fill="#ffffff" />
          <circle cx="5.4" cy="7.6" r="0.65" fill="#ffffff" />
          <circle cx="8.6" cy="7.6" r="0.65" fill="#ffffff" />
        </>
      );
    case 'CA':
      return (
        <>
          <rect x="0" y="0" width="6" height="18" fill="#ff0000" />
          <rect x="6" y="0" width="12" height="18" fill="#ffffff" />
          <rect x="18" y="0" width="6" height="18" fill="#ff0000" />
          <polygon
            points="12,3.6 13.1,6.8 15.2,6.2 14.3,8.6 15.8,9.8 13.4,10.7 13.7,12.2 12.4,11.8 12.4,14.4 11.6,14.4 11.6,11.8 10.3,12.2 10.6,10.7 8.2,9.8 9.7,8.6 8.8,6.2 10.9,6.8"
            fill="#ff0000"
          />
        </>
      );
    case 'BR':
      return (
        <>
          <rect width="24" height="18" fill="#009c3b" />
          <polygon points="12,2.2 21.4,9 12,15.8 2.6,9" fill="#ffdf00" />
          <circle cx="12" cy="9" r="3.6" fill="#002776" />
          <path d="M8.8 8.3Q12 7.2 15.3 9.7" fill="none" stroke="#ffffff" strokeWidth="0.9" />
        </>
      );
    case 'AR':
      return (
        <>
          <rect x="0" y="0" width="24" height="6" fill="#74acdf" />
          <rect x="0" y="6" width="24" height="6" fill="#ffffff" />
          <rect x="0" y="12" width="24" height="6" fill="#74acdf" />
          <circle cx="12" cy="9" r="1.8" fill="#f6b40e" />
        </>
      );
    case 'CL':
      return (
        <>
          <rect x="0" y="0" width="24" height="9" fill="#ffffff" />
          <rect x="0" y="9" width="24" height="9" fill="#d52b1e" />
          <rect x="0" y="0" width="9" height="9" fill="#0039a6" />
          <polygon points={starPoints(4.5, 4.5, 2.3, 0.9)} fill="#ffffff" />
        </>
      );
    case 'UY':
      return (
        <>
          <rect width="24" height="18" fill="#ffffff" />
          <rect x="0" y="2" width="24" height="2" fill="#0038a8" />
          <rect x="0" y="6" width="24" height="2" fill="#0038a8" />
          <rect x="0" y="10" width="24" height="2" fill="#0038a8" />
          <rect x="0" y="14" width="24" height="2" fill="#0038a8" />
          <rect x="0" y="0" width="9.6" height="9.6" fill="#ffffff" />
          <circle cx="4.8" cy="4.8" r="2.2" fill="#fcd116" stroke="#b37b00" strokeWidth="0.5" />
        </>
      );
    case 'EU':
      return (
        <>
          <rect width="24" height="18" fill="#003399" />
          {EU_STAR_CENTERS.map((pt, idx) => (
            <circle key={idx} cx={pt.cx.toFixed(2)} cy={pt.cy.toFixed(2)} r="0.85" fill="#ffcc00" />
          ))}
        </>
      );
    default:
      return (
        <>
          <rect width="24" height="18" fill="#202832" />
          <text
            x="12"
            y="12.2"
            textAnchor="middle"
            fill="#e6ebf1"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="ui-monospace, Menlo, Consolas, monospace"
          >
            {code.slice(0, 2) || '--'}
          </text>
        </>
      );
  }
}

export function CountryFlag({
  code,
  size = 'sm',
  label,
  decorative = false,
  className = '',
}: CountryFlagProps) {
  const normalized = code.trim().toUpperCase();
  const dim = SIZE_DIMENSIONS[size];
  const resolvedLabel = label ?? COUNTRY_NAME_BY_CODE.get(normalized) ?? normalized;

  return (
    <svg
      width={dim.width}
      height={dim.height}
      viewBox="0 0 24 18"
      fill="none"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : `${resolvedLabel} 国旗`}
      aria-hidden={decorative ? 'true' : undefined}
      data-country-flag={normalized}
      className={`inline-block shrink-0 align-middle ${dim.cls} ${className}`.trim()}
    >
      {!decorative ? <title>{`${resolvedLabel} (${normalized})`}</title> : null}
      {renderFlagArtwork(normalized)}
      {/* Subtle 1px inset outline so dark stripes stay defined on dark slate surfaces */}
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="17"
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
      />
    </svg>
  );
}
