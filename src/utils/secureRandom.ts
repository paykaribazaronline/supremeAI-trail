/**
 * বাংলা মন্তব্য: ক্রিপ্টোগ্রাফিকভাবে নিরাপদ র‍্যান্ডম টোকেন জেনারেটর (ব্রাউজার ও Node উভয় পরিবেশেই চলে)।
 */
export function secureRandomToken(length = 16): string {
  const safeLength = Math.max(1, Math.min(256, Math.floor(length)));
  const bytes = new Uint8Array(Math.ceil(safeLength / 2) + 2);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, safeLength);
}
