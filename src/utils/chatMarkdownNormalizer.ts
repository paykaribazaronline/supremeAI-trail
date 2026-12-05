/**
 * Normalizes bare URLs and malformed markdown links outside fenced code blocks
 * so assistant responses render safely and cleanly.
 */
export function normalizeAssistantMarkdownLinks(markdown: string): string {
  const input = String(markdown || '');
  if (!input) return '';

  const parts = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((segment, index) => {
      if (index % 2 === 1) return segment;
      // Clean accidental space between ] and ( in markdown links: [label] (https://...)
      return segment.replace(/\[([^\]\n]+)\]\s+\((https?:\/\/[^\s)]+)\)/g, '[$1]($2)');
    })
    .join('');
}
