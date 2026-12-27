// Current app version. Bump this whenever a new release is published.
export const APP_VERSION = '1.1.0';

export interface ReleaseInfo {
  tag: string;          // e.g. "v1.1.0"
  title: string;
  notes: string;
  pageUrl: string;      // GitHub release page
  downloadUrl: string;  // APK or first asset
}

const REPO = 'mohamedidris0429/-promptiq';

// Compare two dotted version strings. Returns true when `latest` is newer than `current`.
export function isNewerVersion(current: string, latest: string): boolean {
  const a = current.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = latest.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (y > x) return true;
    if (y < x) return false;
  }
  return false;
}

export async function fetchLatestRelease(): Promise<ReleaseInfo | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag = String(data.tag_name || '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apk = assets.find((a: any) => String(a.name || '').toLowerCase().endsWith('.apk'));
    const rawDownload = apk?.browser_download_url || assets[0]?.browser_download_url || data.html_url;
    // Only open release links hosted on GitHub over HTTPS. Anything else falls back to the release page.
    let safeUrl = `https://github.com/${REPO}/releases`;
    try {
      const parsed = new URL(String(rawDownload || ''));
      if (parsed.protocol === 'https:' && /(^|\.)github\.com$/i.test(parsed.hostname)) safeUrl = parsed.toString();
      else if (parsed.protocol === 'https:' && /(^|\.)githubusercontent\.com$/i.test(parsed.hostname)) safeUrl = parsed.toString();
    } catch { /* keep fallback */ }
    const downloadUrl = safeUrl;
    return {
      tag,
      title: String(data.name || tag),
      notes: String(data.body || ''),
      pageUrl: String(data.html_url || `https://github.com/${REPO}/releases`),
      downloadUrl: String(downloadUrl),
    };
  } catch {
    return null;
  }
}
