export interface BrowserNavigationIntent {
  url: string;
  rawTarget: string;
  action: 'open' | 'read' | 'search';
}

export interface BrowserSnapshotLike {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  url: string;
  title: string;
  statusCode: number | null;
  textPreview: string;
  error: string | null;
}

const KNOWN_SITES: Record<string, string> = {
  google: 'https://www.google.com',
  youtube: 'https://www.youtube.com',
  github: 'https://github.com',
  gmail: 'https://mail.google.com',
  wikipedia: 'https://en.wikipedia.org',
  facebook: 'https://www.facebook.com',
  reddit: 'https://www.reddit.com',
};

export function detectBrowserNavigationIntent(text: string): BrowserNavigationIntent | null {
  const raw = String(text || '').trim();
  if (!raw) return null;

  const urlMatch = raw.match(/\b(https?:\/\/[^\s"'<>]+)\b/i);
  const hasNavVerb =
    /\b(open|visit|browse|go to|navigate|load|fetch|scrape|read|check|summarize|খোলো|ওপেন|দেখো|ভিজিট)\b/i.test(
      raw
    );
  if (urlMatch && hasNavVerb) {
    return {
      url: urlMatch[1].replace(/[.,;!?)]+$/, ''),
      rawTarget: urlMatch[1],
      action: /\b(read|summarize|check|scrape|fetch)\b/i.test(raw) ? 'read' : 'open',
    };
  }

  const siteMatch = raw.match(
    /\b(?:open|visit|go to|browse|navigate to)\s+(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z]{2,})+(?:\/\S*)?)\b/i
  );
  if (siteMatch) {
    const target = siteMatch[1].replace(/[.,;!?)]+$/, '');
    return {
      url: /^https?:\/\//i.test(target) ? target : `https://${target}`,
      rawTarget: target,
      action: 'open',
    };
  }

  const shortcutMatch = raw.match(
    /\b(?:open|visit|go to|launch)\s+(google|youtube|github|gmail|wikipedia|facebook|reddit)\b/i
  );
  if (shortcutMatch) {
    const key = shortcutMatch[1].toLowerCase();
    return {
      url: KNOWN_SITES[key],
      rawTarget: shortcutMatch[1],
      action: 'open',
    };
  }

  return null;
}

export function buildBrowserSystemContext(
  intent: BrowserNavigationIntent,
  snapshot: BrowserSnapshotLike | null
): string {
  if (!snapshot) {
    return `[WORKSPACE BROWSER CONTEXT]\nTarget URL: ${intent.url}\nStatus: Navigation initiated in Workspace Browser tab.`;
  }
  if (snapshot.status === 'loaded') {
    return [
      '[WORKSPACE BROWSER CONTEXT — LIVE PAGE LOADED]',
      `URL: ${snapshot.url || intent.url}`,
      `Title: ${snapshot.title || '(untitled)'}`,
      `HTTP Status: ${snapshot.statusCode ?? 200}`,
      'Visible Page Excerpt:',
      (snapshot.textPreview || '').slice(0, 4000),
      'Answer directly using the loaded page excerpt above. Do NOT claim you cannot browse websites.',
    ].join('\n');
  }
  return [
    '[WORKSPACE BROWSER CONTEXT]',
    `Target URL: ${snapshot.url || intent.url}`,
    `Status: ${snapshot.status}`,
    ...(snapshot.error ? [`Error: ${snapshot.error}`] : []),
  ].join('\n');
}

export function buildGroundedBrowserMessage(
  intent: BrowserNavigationIntent,
  snapshot: BrowserSnapshotLike | null,
  language: 'en' | 'bn' = 'en'
): string {
  const url = snapshot?.url || intent.url;
  const title = snapshot?.title || url;
  if (snapshot?.status === 'loaded') {
    const preview = (snapshot.textPreview || '').trim().slice(0, 600);
    if (language.startsWith('bn')) {
      return `**${title}** (${url}) ব্রাউজারে খোলা হয়েছে।\n\n${preview || 'পেজটি সফলভাবে লোড হয়েছে।'}`;
    }
    return `Opened **${title}** (${url}) in the Workspace Browser.\n\n${preview || 'Page loaded successfully.'}`;
  }
  if (language.startsWith('bn')) {
    return `${url} খোলার চেষ্টা করা হয়েছে${snapshot?.error ? ` (ত্রুটি: ${snapshot.error})` : ''}।`;
  }
  return `Attempted to open ${url}${snapshot?.error ? ` (${snapshot.error})` : ''}.`;
}

export function rewriteBrowserRefusalIfNeeded(
  content: string,
  intent: BrowserNavigationIntent,
  snapshot: BrowserSnapshotLike | null,
  language: 'en' | 'bn' = 'en'
): string {
  const text = String(content || '');
  const looksLikeRefusal =
    /\b(cannot browse|can't browse|unable to access external|don't have internet|cannot open websites|cannot visit url|do not have the ability to browse)\b/i.test(
      text
    );
  if (looksLikeRefusal && snapshot && snapshot.status === 'loaded') {
    return buildGroundedBrowserMessage(intent, snapshot, language);
  }
  return text;
}

export function toBrowserNavigationMetadata(
  intent: BrowserNavigationIntent,
  snapshot: BrowserSnapshotLike | null
): {
  url: string;
  title: string;
  status: 'idle' | 'loading' | 'loaded' | 'error';
  statusCode: number | null;
  error: string | null;
} {
  return {
    url: snapshot?.url || intent.url,
    title: snapshot?.title || intent.rawTarget || intent.url,
    status: snapshot?.status || 'loading',
    statusCode: snapshot?.statusCode ?? null,
    error: snapshot?.error ?? null,
  };
}
