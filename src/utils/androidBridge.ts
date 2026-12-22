import { Capacitor, registerPlugin } from '@capacitor/core';

interface AndroidDownloaderPluginInterface {
  saveBase64File(options: {
    base64Data: string;
    fileName: string;
    mimeType: string;
  }): Promise<{ saved: boolean; fileName: string }>;
}

const AndroidDownloader = registerPlugin<AndroidDownloaderPluginInterface>('AndroidDownloader');

export function isRunningInNativeAPK(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Installs a transparent download bridge ONLY when running inside the Android APK WebView.
 * In regular web browsers and PWAs, this function is a complete no-op so all behavior stays 100% identical.
 */
export function initAndroidAPKBridge(): void {
  if (typeof window === 'undefined' || !isRunningInNativeAPK()) {
    return;
  }

  const blobCache = new Map<string, Blob>();
  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  const originalRevokeObjectURL = URL.revokeObjectURL.bind(URL);
  const originalAnchorClick = HTMLAnchorElement.prototype.click;

  URL.createObjectURL = (obj: Blob | MediaSource): string => {
    const url = originalCreateObjectURL(obj);
    if (obj instanceof Blob) {
      blobCache.set(url, obj);
      window.setTimeout(() => {
        blobCache.delete(url);
      }, 60_000);
    }
    return url;
  };

  URL.revokeObjectURL = (url: string): void => {
    window.setTimeout(() => {
      blobCache.delete(url);
      try {
        originalRevokeObjectURL(url);
      } catch {
        // Ignore already-revoked URLs
      }
    }, 10_000);
  };

  const sendBlobToAndroid = (blob: Blob, fileName: string) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (base64) {
        AndroidDownloader.saveBase64File({
          base64Data: base64,
          fileName: fileName || 'teacher_gradebook_file',
          mimeType: blob.type || 'application/octet-stream',
        }).catch(() => {});
      }
    };
    reader.readAsDataURL(blob);
  };

  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    const href = this.getAttribute('href') || this.href || '';
    const downloadAttr = this.getAttribute('download') || this.download || '';

    if (downloadAttr && href.startsWith('blob:')) {
      const cachedBlob = blobCache.get(href);
      if (cachedBlob) {
        sendBlobToAndroid(cachedBlob, downloadAttr);
        return;
      }
      fetch(href)
        .then((res) => res.blob())
        .then((blob) => sendBlobToAndroid(blob, downloadAttr))
        .catch(() => {
          originalAnchorClick.call(this);
        });
      return;
    }

    if (downloadAttr && href.startsWith('data:')) {
      const match = href.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
      if (match) {
        const mimeType = match[1] || 'application/octet-stream';
        const isBase64 = Boolean(match[2]);
        const payload = match[3] || '';
        const base64 = isBase64
          ? payload
          : btoa(unescape(encodeURIComponent(decodeURIComponent(payload))));
        AndroidDownloader.saveBase64File({
          base64Data: base64,
          fileName: downloadAttr,
          mimeType,
        }).catch(() => {});
        return;
      }
    }

    originalAnchorClick.call(this);
  };
}
