/**
 * বাংলা মন্তব্য: Safari Private Mode ও সীমিত WebView-এ localStorage ক্র্যাশ এড়াতে নিরাপদ র‍্যাপার (#309)।
 */
const memoryFallback = new Map<string, string>();

function getNativeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export const safeStorage = {
  getItem(key: string): string | null {
    try {
      const storage = getNativeStorage();
      if (storage) {
        return storage.getItem(key);
      }
    } catch {
      // Fallback to in-memory map
    }
    return memoryFallback.has(key) ? (memoryFallback.get(key) ?? null) : null;
  },

  setItem(key: string, value: string): boolean {
    memoryFallback.set(key, value);
    try {
      const storage = getNativeStorage();
      if (storage) {
        storage.setItem(key, value);
        return true;
      }
      return true;
    } catch {
      // Quota or privacy mode error
      return false;
    }
  },

  getJson<T>(key: string, fallback: T): T {
    try {
      const raw = this.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as T;
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  },

  setJson(key: string, value: unknown): boolean {
    try {
      return this.setItem(key, JSON.stringify(value));
    } catch {
      return false;
    }
  },

  removeItem(key: string): void {
    memoryFallback.delete(key);
    try {
      const storage = getNativeStorage();
      if (storage) {
        storage.removeItem(key);
      }
    } catch {
      // Ignore storage removal errors
    }
  },

  clear(): void {
    memoryFallback.clear();
    try {
      const storage = getNativeStorage();
      if (storage) {
        storage.clear();
      }
    } catch {
      // Ignore clear errors
    }
  },

  key(index: number): string | null {
    try {
      const storage = getNativeStorage();
      if (storage) {
        return storage.key(index);
      }
    } catch {
      // Fallback
    }
    return Array.from(memoryFallback.keys())[index] ?? null;
  },

  get length(): number {
    try {
      const storage = getNativeStorage();
      if (storage) {
        return storage.length;
      }
    } catch {
      // Fallback
    }
    return memoryFallback.size;
  },
};
