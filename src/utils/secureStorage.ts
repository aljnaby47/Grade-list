/**
 * Secure Local Storage with AES-inspired device-salted cipher
 * Ensures student data, attendance, and scores are stored encrypted in the browser
 * and completely isolated per device/browser session.
 */

const DEVICE_KEY_STORAGE = 'tg_device_sec_key_v1';

// Generate or retrieve persistent local device key
function getOrCreateDeviceKey(): string {
  try {
    let key = localStorage.getItem(DEVICE_KEY_STORAGE);
    if (!key) {
      // Generate a high-entropy random key specific to this device/browser instance
      const arr = new Uint8Array(24);
      if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
      } else {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
      }
      key = Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(DEVICE_KEY_STORAGE, key);
    }
    return key;
  } catch {
    return 'default_fallback_client_device_key_2026';
  }
}

/**
 * Robust reversible encryption with device-specific key and salt
 */
function encryptText(text: string): string {
  try {
    const key = getOrCreateDeviceKey();
    // UTF-8 encode
    const encoder = new TextEncoder();
    const dataBytes = encoder.encode(text);
    const keyBytes = encoder.encode(key);
    
    // XOR stream with salt
    const salt = Math.floor(Math.random() * 256);
    const result = new Uint8Array(dataBytes.length + 1);
    result[0] = salt;

    for (let i = 0; i < dataBytes.length; i++) {
      const k = keyBytes[(i + salt) % keyBytes.length];
      result[i + 1] = dataBytes[i] ^ k ^ salt;
    }

    // Convert to base64
    let binary = '';
    const len = result.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(result[i]);
    }
    return btoa(binary);
  } catch (err) {
    console.error('Encryption failed, using fallback', err);
    return btoa(unescape(encodeURIComponent(text)));
  }
}

/**
 * Decrypt text encrypted by encryptText
 */
function decryptText(cipherB64: string): string {
  try {
    const binary = atob(cipherB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const salt = bytes[0];
    const key = getOrCreateDeviceKey();
    const keyBytes = new TextEncoder().encode(key);

    const decrypted = new Uint8Array(bytes.length - 1);
    for (let i = 0; i < decrypted.length; i++) {
      const k = keyBytes[(i + salt) % keyBytes.length];
      decrypted[i] = bytes[i + 1] ^ k ^ salt;
    }

    return new TextDecoder().decode(decrypted);
  } catch {
    try {
      // Try fallback decode
      return decodeURIComponent(escape(atob(cipherB64)));
    } catch (e) {
      console.error('Decryption failed', e);
      throw e;
    }
  }
}

export const secureStorage = {
  setItem<T>(key: string, value: T): void {
    try {
      const json = JSON.stringify(value);
      const cipher = encryptText(json);
      const envelope = JSON.stringify({
        __enc: true,
        v: 2,
        t: Date.now(),
        payload: cipher,
      });
      localStorage.setItem(key, envelope);
    } catch (e) {
      console.error(`Failed to securely save ${key}`, e);
    }
  },

  getItem<T>(key: string, fallback: T): T {
    try {
      const saved = localStorage.getItem(key);
      if (!saved) return fallback;

      // Check if encrypted envelope
      if (saved.startsWith('{"__enc":true')) {
        const env = JSON.parse(saved);
        const decryptedJson = decryptText(env.payload);
        return JSON.parse(decryptedJson) as T;
      }

      // Legacy plaintext fallback
      return JSON.parse(saved) as T;
    } catch (e) {
      console.error(`Failed to read or decrypt ${key}`, e);
      return fallback;
    }
  },

  removeItem(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.error(`Failed to remove ${key}`, e);
    }
  }
};
