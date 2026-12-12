export interface IOSProfileOptions {
  appUrl?: string;
  appName?: string;
  organizationName?: string;
  iconBase64?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
    .replace(/[xy]/g, (c) => {
      const r = Math.floor(Math.random() * 16);
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    })
    .toUpperCase();
}

export function normalizeSafeAppUrl(rawUrl?: string): string {
  const fallback =
    typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://localhost:3000/';
  if (!rawUrl) return fallback;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback;
    }
    return `${parsed.origin}/`;
  } catch {
    return fallback;
  }
}

export function buildIOSMobileConfigXml(options: IOSProfileOptions = {}): string {
  const safeUrl = normalizeSafeAppUrl(options.appUrl);
  const hostSlug = (() => {
    try {
      return new URL(safeUrl).hostname.replace(/[^a-zA-Z0-9.-]/g, '-');
    } catch {
      return 'autogaragepro';
    }
  })();

  const appName = escapeXml(options.appName || 'AUTO GARAGE PRO');
  const orgName = escapeXml(
    options.organizationName || 'ห้างหุ้นส่วนจำกัด ณัฐเจริญยนต์ (AUTO GARAGE PRO)',
  );
  const webClipUuid = generateUuidV4();
  const rootUuid = generateUuidV4();
  const cleanIconBase64 = (options.iconBase64 || '').replace(/[^A-Za-z0-9+/=]/g, '');

  const iconBlock = cleanIconBase64
    ? `      <key>Icon</key>
      <data>${cleanIconBase64}</data>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
${iconBlock}
      <key>IgnoreManifestScope</key>
      <false/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>${appName}</string>
      <key>PayloadDescription</key>
      <string>ติดตั้งทางลัดแอป ${appName} บนหน้าจอโฮม iPhone และ iPad</string>
      <key>PayloadDisplayName</key>
      <string>${appName} (Web App)</string>
      <key>PayloadIdentifier</key>
      <string>com.autogaragepro.webclip.${escapeXml(hostSlug)}</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${webClipUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(safeUrl)}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>โปรไฟล์สำหรับติดตั้งแอปพลิเคชัน ${appName} ลงบนหน้าจอโฮม iOS / iPadOS</string>
  <key>PayloadDisplayName</key>
  <string>${appName}</string>
  <key>PayloadIdentifier</key>
  <string>com.autogaragepro.profile.${escapeXml(hostSlug)}</string>
  <key>PayloadOrganization</key>
  <string>${orgName}</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${rootUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}

async function fetchAppleTouchIconBase64(): Promise<string> {
  try {
    const res = await fetch('/apple-touch-icon.png');
    if (!res.ok) return '';
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  } catch {
    return '';
  }
}

export function getIOSMobileConfigDownloadUrl(appOrigin?: string): string {
  const safeOrigin = encodeURIComponent(normalizeSafeAppUrl(appOrigin));
  return `/api/ios/mobileconfig?origin=${safeOrigin}`;
}

/**
 * Triggers real download of `AutoGaragePro.mobileconfig` for iPhone/iPad installation.
 * Uses the Express HTTP endpoint when available (so iOS Safari shows the native
 * "Allow Configuration Profile" prompt immediately), and falls back to generating
 * the identical `.mobileconfig` file in-browser on static hosts like Netlify.
 */
export async function downloadIOSInstallProfile(): Promise<'server' | 'client'> {
  const safeOrigin = normalizeSafeAppUrl();
  const apiUrl = getIOSMobileConfigDownloadUrl(safeOrigin);

  try {
    const probe = await fetch(apiUrl, { method: 'HEAD' });
    const contentType = (probe.headers.get('content-type') || '').toLowerCase();
    if (probe.ok && contentType.includes('apple-aspen-config')) {
      window.location.assign(apiUrl);
      return 'server';
    }
  } catch {
    // Fall back to client-side file generation when backend API is unavailable (e.g. static hosting)
  }

  const iconBase64 = await fetchAppleTouchIconBase64();
  const xml = buildIOSMobileConfigXml({
    appUrl: safeOrigin,
    iconBase64,
  });

  const blob = new Blob([xml], { type: 'application/x-apple-aspen-config' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = 'AutoGaragePro.mobileconfig';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return 'client';
}
