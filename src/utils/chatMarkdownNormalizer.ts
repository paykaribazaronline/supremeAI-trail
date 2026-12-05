/**
 * বাংলা মন্তব্য: অ্যাসিস্ট্যান্ট মার্কডাউনের ভাঙা বা খালি লিংক ও বেয়ার URL পরিষ্কার করে।
 */
export function normalizeAssistantMarkdownLinks(markdown: string): string {
  const raw = String(markdown || '');
  if (!raw) return '';

  // Avoid touching fenced code blocks
  const parts = raw.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      // Fix accidental whitespace between ] and ( in markdown links
      let normalized = part.replace(/\[([^\]]+)\]\s+\((https?:\/\/[^)\s]+)\)/g, '[$1]($2)');
      // Strip javascript:/data: hrefs inside markdown links for safety
      normalized = normalized.replace(
        /\[([^\]]+)\]\(\s*(?:javascript|vbscript|data):[^)]*\)/gi,
        '$1'
      );
      return normalized;
    })
    .join('');
}
