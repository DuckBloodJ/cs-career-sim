import { useMemo } from 'react';
import { buildQrSvgGeometry, getSiteShareInfo } from '../utils/exportImage';

interface ShareQrFooterProps {
  variant: 'gold' | 'slate';
  subtitle: string;
  testId: string;
  siteUrl?: string;
  siteHost?: string;
}

const PALETTE = {
  gold: {
    borderClass: 'border-t border-[rgba(201,162,75,0.3)]',
    brandClass: 'text-[#e5c97b]',
    metaClass: 'text-[#b4bcc6]',
    frameBorderClass: 'border border-[rgba(201,162,75,0.45)] bg-[#11100d]',
    qrFg: '#d6b462',
    qrBg: '#11100d',
  },
  slate: {
    borderClass: 'border-t border-[var(--border-subtle)]',
    brandClass: 'text-[var(--text-primary)]',
    metaClass: 'text-[var(--text-secondary)]',
    frameBorderClass: 'border border-[var(--border-strong)] bg-[var(--bg-base)]',
    qrFg: '#c5d0dc',
    qrBg: '#12161b',
  },
} as const;

export function ShareQrFooter({
  variant,
  subtitle,
  testId,
  siteUrl,
  siteHost,
}: ShareQrFooterProps) {
  const resolved = useMemo(() => {
    const info = getSiteShareInfo();
    return {
      url: siteUrl ?? info.url,
      shortHost: siteHost ?? info.shortHost,
    };
  }, [siteHost, siteUrl]);

  const qr = useMemo(() => buildQrSvgGeometry(resolved.url, 2), [resolved.url]);
  const palette = PALETTE[variant];

  return (
    <footer
      data-testid={`${testId}-footer`}
      className={`mt-4 flex items-center justify-between gap-3 pt-3 ${palette.borderClass}`}
    >
      <div className="min-w-0">
        <p
          translate="no"
          className={`font-num text-[11px] font-semibold uppercase tracking-[0.14em] ${palette.brandClass}`}
        >
          CS CAREER SIMULATOR
        </p>
        <p className={`mt-0.5 truncate text-[11px] ${palette.metaClass}`}>{subtitle}</p>
        <p translate="no" className={`font-num mt-0.5 truncate text-[11px] ${palette.metaClass}`}>
          {resolved.shortHost}
        </p>
      </div>

      <div className={`shrink-0 p-1 ${palette.frameBorderClass}`}>
        <svg
          data-testid={testId}
          width="52"
          height="52"
          viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
          role="img"
          aria-label={`网站分享二维码 ${resolved.shortHost}`}
          className="block h-[52px] w-[52px]"
        >
          <title>{resolved.url}</title>
          <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill={palette.qrBg} />
          <path d={qr.pathData} fill={palette.qrFg} shapeRendering="crispEdges" />
        </svg>
      </div>
    </footer>
  );
}
