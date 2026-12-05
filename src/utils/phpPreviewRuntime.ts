import type { VirtualProjectFile } from './artifactStreamParser';

export interface VirtualPhpExecutionResult {
  html: string;
  statusCode: number;
  headers: Record<string, string>;
  route: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * বাংলা মন্তব্য: ভার্চুয়াল PHP প্রজেক্টের নিরাপদ ক্লায়েন্ট-সাইড প্রিভিউ এমুলেটর (কোনো eval নয়)।
 */
export function executeVirtualPhpProject(params: {
  files: ReadonlyArray<VirtualProjectFile>;
  entryPath?: string;
  route?: string;
  method?: string;
  formData?: Record<string, string>;
}): VirtualPhpExecutionResult {
  const route = params.route || '/';
  const entry =
    params.files.find((f) => f.path === params.entryPath) ||
    params.files.find((f) => /index\.php$/i.test(f.path)) ||
    params.files.find((f) => /\.php$/i.test(f.path)) ||
    params.files[0];

  if (!entry) {
    return {
      html: '<!doctype html><html><body><p>No PHP entry file found.</p></body></html>',
      statusCode: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      route,
    };
  }

  const vars: Record<string, string> = {};
  const formData = params.formData ?? {};
  const rendered = entry.content.replace(/<\?(?:php)?([\s\S]*?)\?>/gi, (_m, block: string) => {
    const out: string[] = [];
    for (const line of block.split(/[\r\n;]+/)) {
      const assign = line.match(/^\s*\$([A-Za-z_]\w*)\s*=\s*['"]([^'"]*)['"]\s*$/);
      if (assign) {
        vars[assign[1]] = assign[2];
        continue;
      }
      const echoStr = line.match(/^\s*(?:echo|print)\s+['"]([^'"]*)['"]\s*$/i);
      if (echoStr) {
        out.push(escapeHtml(echoStr[1]));
        continue;
      }
      const echoVar = line.match(/^\s*(?:echo|print)\s+\$([A-Za-z_]\w*)\s*$/i);
      if (echoVar) {
        out.push(escapeHtml(vars[echoVar[1]] ?? formData[echoVar[1]] ?? ''));
      }
    }
    return out.join('');
  });

  const html = /<html[\s>]/i.test(rendered)
    ? rendered
    : `<!doctype html><html><head><meta charset="utf-8" /></head><body>${rendered}</body></html>`;

  return {
    html,
    statusCode: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
    route,
  };
}
