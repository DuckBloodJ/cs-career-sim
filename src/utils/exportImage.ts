import { toPng } from 'html-to-image';
import QRCode from 'qrcode';

export const DEFAULT_SITE_URL = 'https://cs-career-sim.pages.dev';
export const DEFAULT_SITE_HOST = 'cs-career-sim.pages.dev';

export interface SiteShareInfo {
  url: string;
  shortHost: string;
}

export interface QrSvgGeometry {
  moduleSize: number;
  viewBoxSize: number;
  pathData: string;
}

export interface ExportPngOptions {
  backgroundColor?: string;
  pixelRatio?: number;
}

/**
 * Resolves the canonical share URL & compact host label.
 * Uses the active public origin in production and falls back to the Pages domain in local/SSR runs.
 */
export function getSiteShareInfo(): SiteShareInfo {
  if (typeof window === 'undefined' || !window.location) {
    return { url: DEFAULT_SITE_URL, shortHost: DEFAULT_SITE_HOST };
  }
  const { protocol, host, hostname, origin } = window.location;
  const isHttp = protocol === 'http:' || protocol === 'https:';
  const isLocal =
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.local');

  if (isHttp && !isLocal && origin && host) {
    return { url: origin, shortHost: host };
  }
  return { url: DEFAULT_SITE_URL, shortHost: DEFAULT_SITE_HOST };
}

/**
 * Generates deterministic, zero-network SVG path geometry for a QR code synchronously.
 * Merges adjacent dark modules on each row into horizontal runs to avoid hairline seams when scaled.
 */
export function buildQrSvgGeometry(text: string, margin = 2): QrSvgGeometry {
  const payload = text.trim() || DEFAULT_SITE_URL;
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const safeMargin = Math.max(0, Math.floor(margin));
  const segments: string[] = [];

  for (let row = 0; row < size; row += 1) {
    let col = 0;
    while (col < size) {
      if (!qr.modules.get(row, col)) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < size && qr.modules.get(row, col)) {
        col += 1;
      }
      const run = col - start;
      segments.push(`M${start + safeMargin} ${row + safeMargin}h${run}v1h-${run}z`);
    }
  }

  return {
    moduleSize: size,
    viewBoxSize: size + safeMargin * 2,
    pathData: segments.join(''),
  };
}

export function sanitizeExportFilename(baseName: string): string {
  const cleaned = baseName
    .trim()
    .replace(/\.png$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${cleaned || 'cs-career-sim'}.png`;
}

/**
 * Waits for loaded fonts, captures the given DOM element at 2x resolution via html-to-image,
 * and triggers a clean browser PNG download.
 */
export async function exportElementToPng(
  node: HTMLElement,
  filename: string,
  options: ExportPngOptions = {},
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font readiness fails
    }
  }

  const dataUrl = await toPng(node, {
    pixelRatio: options.pixelRatio ?? 2,
    cacheBust: true,
    backgroundColor: options.backgroundColor,
  });

  const safeFilename = sanitizeExportFilename(filename);
  if (typeof document !== 'undefined') {
    const anchor = document.createElement('a');
    anchor.download = safeFilename;
    anchor.href = dataUrl;
    anchor.rel = 'noopener';
    document.body?.appendChild?.(anchor);
    anchor.click();
    anchor.remove?.();
  }

  return dataUrl;
}
