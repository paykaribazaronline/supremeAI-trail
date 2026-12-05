/**
 * Safe localStorage wrapper that gracefully falls back to an in-memory map
 * in SSR, Safari Private Mode, or restricted WebView environments.
 */
const memoryFallback = new Map<string, string>();

function getNativeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export const safeStorage = {
  getItem(key: string): string | null {
    const store = getNativeStorage();
    if (store) {
      try {
        return store.getItem(key);
      } catch {
        // Fall back to memory map
      }
    }
    return memoryFallback.has(key) ? (memoryFallback.get(key) ?? null) : null;
  },

  setItem(key: string, value: string): boolean {
    const str = String(value);
    memoryFallback.set(key, str);
    const store = getNativeStorage();
    if (store) {
      try {
        store.setItem(key, str);
        return true;
      } catch {
        return false;
      }
    }
    return true;
  },

  removeItem(key: string): void {
    memoryFallback.delete(key);
    const store = getNativeStorage();
    if (store) {
      try {
        store.removeItem(key);
      } catch {
        // Ignore storage write errors
      }
    }
  },

  clear(): void {
    memoryFallback.clear();
    const store = getNativeStorage();
    if (store) {
      try {
        store.clear();
      } catch {
        // Ignore
      }
    }
  },

  keys(): string[] {
    const store = getNativeStorage();
    if (store) {
      try {
        const out: string[] = [];
        for (let i = 0; i < store.length; i += 1) {
          const k = store.key(i);
          if (k !== null) out.push(k);
        }
        return out;
      } catch {
        // Fall through
      }
    }
    return Array.from(memoryFallback.keys());
  },

  getJson<T>(key: string, fallback: T): T {
    const raw = this.getItem(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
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
};
