/**
 * Shared HTML/JSON/cookie formatting and srcdoc runtime shim builder used by both
 * the Express `/api/workspace/browser-proxy` route (`server.ts`) and the Cloudflare
 * Pages Edge Function (`functions/api/workspace/browser-proxy.ts`).
 */

export function extractCapturedCookieHeader(headers: Headers): string {
  const hWithGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  const rawList: string[] =
    typeof hWithGetSetCookie.getSetCookie === 'function'
      ? hWithGetSetCookie.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie') as string]
        : [];
  const pairs: string[] = [];
  for (const raw of rawList) {
    const firstSegment = raw.split(';')[0]?.trim();
    if (firstSegment && firstSegment.includes('=')) {
      pairs.push(firstSegment);
    }
  }
  return pairs.join('; ');
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const BASIC_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: ' ',
};

/**
 * Single-pass decode so `&amp;lt;` becomes the literal text `&lt;` — decoding
 * `&amp;` first and then `&lt;` would double-unescape it into `<`.
 */
export function decodeBasicEntities(value: string): string {
  return value
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_m, name: string) => BASIC_ENTITIES[name])
    .trim();
}

/**
 * Removes every tag, repeating until stable so nested fragments such as
 * `<<b>script>` cannot reassemble into a tag, then drops any stray `<` / `>`.
 */
export function stripHtmlTags(value: string, replacement = ''): string {
  let previous: string;
  let current = value;
  do {
    previous = current;
    current = current.replace(/<[^<>]*>/g, replacement);
  } while (current !== previous);
  return current.replace(/[<>]/g, replacement);
}

/** Only http(s) links are offered to the user (blocks javascript:, data:, vbscript:, …). */
export function isSafeNavigableHref(href: string): boolean {
  try {
    const { protocol } = new URL(href);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildJsonViewerHtml(prettyJson: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{background:#090d16;color:#a5f3fc;font-family:ui-monospace,monospace;padding:20px;font-size:13px;line-height:1.6;}pre{white-space:pre-wrap;word-break:break-word;}</style></head><body><pre>${escapeHtmlText(prettyJson)}</pre></body></html>`;
}

export function buildTextViewerHtml(rawBody: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{background:#090d16;color:#e2e8f0;font-family:ui-monospace,monospace;padding:20px;font-size:13px;line-height:1.6;}pre{white-space:pre-wrap;word-break:break-word;}</style></head><body><pre>${escapeHtmlText(rawBody.slice(0, 120000))}</pre></body></html>`;
}

// বাংলা মন্তব্য: প্যারেন্ট অরিজিন ভ্যালিডেশন — কেবল বৈধ http(s) অরিজিন হলে তা postMessage targetOrigin হিসেবে ব্যবহৃত হবে
export function normalizeProxyParentOrigin(rawOrigin?: string | null): string {
  const candidate = String(rawOrigin || '').trim();
  if (!candidate || candidate === 'null' || candidate === '*') return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed origin
  }
  return '';
}

// বাংলা মন্তব্য: রিভার্স প্রক্সি বা নেস্টেড প্রিভিউ ফ্রেম থেকে সঠিক প্যারেন্ট অরিজিন নির্ধারণ
export function resolveProxyParentOrigin(sources: {
  originHeader?: string | null;
  explicitParentOrigin?: string | null;
  refererHeader?: string | null;
  fallbackOrigin?: string | null;
}): string {
  return (
    normalizeProxyParentOrigin(sources.originHeader) ||
    normalizeProxyParentOrigin(sources.explicitParentOrigin) ||
    normalizeProxyParentOrigin(sources.refererHeader) ||
    normalizeProxyParentOrigin(sources.fallbackOrigin)
  );
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Rewrites relative url(...) and @import paths inside a fetched stylesheet so
 * that inlining the CSS inside an about:srcdoc iframe resolves fonts, icons,
 * and background images against the stylesheet's original URL.
 */
export function rewriteCssAssetUrls(cssText: string, stylesheetUrl: string): string {
  const resolveAsset = (raw: string): string => {
    const trimmed = raw.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://')
    ) {
      return trimmed;
    }
    try {
      const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
      return new URL(normalized, stylesheetUrl).toString();
    } catch {
      return trimmed;
    }
  };

  return cssText
    .replace(
      /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi,
      (_match, dq: string | undefined, sq: string | undefined, bare: string | undefined) => {
        const raw = dq ?? sq ?? bare ?? '';
        const resolved = resolveAsset(raw);
        return `url("${resolved.replace(/"/g, '\\"')}")`;
      }
    )
    .replace(
      /@import\s+(?:"([^"]+)"|'([^']+)')/gi,
      (_match, dq: string | undefined, sq: string | undefined) => {
        const raw = dq ?? sq ?? '';
        const resolved = resolveAsset(raw);
        return `@import "${resolved.replace(/"/g, '\\"')}"`;
      }
    );
}

interface InlineStylesheetOptions {
  maxSheets?: number;
  timeoutMs?: number;
  maxBytesPerSheet?: number;
}

/**
 * Fetches external `<link rel="stylesheet">` assets server-side via the caller's
 * SSRF-checked fetcher and inlines them as `<style>` blocks so sites sending
 * strict CORP (`Cross-Origin-Resource-Policy: same-origin`) or CORS headers
 * render accurately inside sandboxed `srcDoc` iframes.
 */
export async function inlineProxiedStylesheets(
  rawHtml: string,
  finalUrl: string,
  fetchStylesheet: (url: URL, signal: AbortSignal) => Promise<Response | null>,
  options: InlineStylesheetOptions = {}
): Promise<string> {
  const maxSheets = options.maxSheets ?? 8;
  const timeoutMs = options.timeoutMs ?? 3500;
  const maxBytesPerSheet = options.maxBytesPerSheet ?? 400_000;

  const linkRegex = /<link\b[^>]*>/gi;
  const matches: Array<{ fullTag: string; href: string; media: string | null }> = [];
  const seenUrls = new Set<string>();

  for (const match of rawHtml.matchAll(linkRegex)) {
    if (matches.length >= maxSheets) break;
    const tag = match[0];
    const relMatch = tag.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const relVal = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase();
    if (!relVal.split(/\s+/).includes('stylesheet')) continue;

    const hrefMatch = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawHref = decodeBasicEntities(hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '');
    if (!rawHref || rawHref.startsWith('data:') || rawHref.startsWith('javascript:')) continue;

    let resolvedHref: string;
    try {
      const normalized = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
      const parsed = new URL(normalized, finalUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      resolvedHref = parsed.toString();
    } catch {
      continue;
    }

    if (seenUrls.has(resolvedHref)) continue;
    seenUrls.add(resolvedHref);

    const mediaMatch = tag.match(/\bmedia\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const media = (mediaMatch?.[1] ?? mediaMatch?.[2] ?? mediaMatch?.[3] ?? '').trim() || null;
    matches.push({ fullTag: tag, href: resolvedHref, media });
  }

  if (matches.length === 0) return rawHtml;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const replacements = new Map<string, string>();

  try {
    await Promise.all(
      matches.map(async (item) => {
        try {
          const parsedUrl = new URL(item.href);
          const res = await fetchStylesheet(parsedUrl, controller.signal);
          if (!res || !res.ok) return;
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (ct && !ct.includes('css') && !ct.includes('text/plain') && !ct.includes('octet-stream')) {
            return;
          }
          const cssText = await res.text();
          if (!cssText || cssText.length > maxBytesPerSheet) return;
          const rewritten = rewriteCssAssetUrls(cssText, item.href).replace(
            /<\/style/gi,
            '<\\/style'
          );
          const mediaAttr = item.media ? ` media="${escapeHtmlAttr(item.media)}"` : '';
          replacements.set(
            item.fullTag,
            `<style data-proxied-href="${escapeHtmlAttr(item.href)}"${mediaAttr}>${rewritten}</style>`
          );
        } catch {
          // Leave original <link> tag intact as graceful fallback
        }
      })
    );
  } finally {
    clearTimeout(timer);
  }

  if (replacements.size === 0) return rawHtml;

  let result = rawHtml;
  for (const [originalTag, styleTag] of replacements.entries()) {
    result = result.replace(originalTag, () => styleTag);
  }
  return result;
}

export function buildSrcdocRuntimeShims(
  finalUrl: string,
  parentOrigin?: string | null
): {
  headInject: string;
  bodyInject: string;
} {
  const safeBase = escapeHtmlAttr(finalUrl);
  const targetOriginLiteral = JSON.stringify(normalizeProxyParentOrigin(parentOrigin));
  // বাংলা মন্তব্য: postToHost হেল্পার হোস্ট উইন্ডোতে নির্ধারিত targetOrigin-এ মেসেজ পাঠায় (নেস্টেড প্রিভিউ ফ্রেমেও সচল থাকে)
  const postToHostHelper =
    `var _hostOrigin=${targetOriginLiteral};` +
    `function _resolveTargetOrigin(){if(_hostOrigin)return _hostOrigin;try{if(document.referrer){var r=new URL(document.referrer).origin;if(r&&r!=='null')return r;}}catch(_){}try{if(window.location&&window.location.origin&&window.location.origin!=='null')return window.location.origin;}catch(_){}return '*';}` +
    `function postToHost(msg){try{if(!window.parent||window.parent===window)return;window.parent.postMessage(msg,_resolveTargetOrigin());}catch(_){}}`;

  const headInject =
    `<base href="${safeBase}" />` +
    `<meta name="referrer" content="no-referrer" />` +
    `<script>(function(){` +
    postToHostHelper +
    `try{var _ls=window.localStorage;}catch(_e){` +
    `var mem=Object.create(null);var fake={getItem:function(k){return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null;},setItem:function(k,v){mem[String(k)]=String(v);},removeItem:function(k){delete mem[String(k)];},clear:function(){mem=Object.create(null);},key:function(i){return Object.keys(mem)[i]||null;},get length(){return Object.keys(mem).length;}};` +
    `try{Object.defineProperty(window,'localStorage',{value:fake,configurable:true});}catch(_){}` +
    `try{Object.defineProperty(window,'sessionStorage',{value:fake,configurable:true});}catch(_){}` +
    `}` +
    `try{var _c=document.cookie;}catch(_ce){` +
    `var _jar=Object.create(null);` +
    `try{Object.defineProperty(document,'cookie',{configurable:true,get:function(){return Object.keys(_jar).map(function(k){return k+'='+_jar[k];}).join('; ');},set:function(v){var pair=String(v||'').split(';')[0];var eq=pair.indexOf('=');if(eq>0){var k=pair.slice(0,eq).trim();var val=pair.slice(eq+1).trim();if(k){_jar[k]=val;postToHost({channel:'supremeai-browser',type:'cookies-captured',cookies:Object.keys(_jar).map(function(ck){return ck+'='+_jar[ck];}).join('; ')});}}}});}catch(_){}` +
    `}` +
    `try{var NativeURL=window.URL;if(NativeURL){var SafeURL=function(u,b){var baseArg=b;if(typeof baseArg==='string'&&(baseArg==='about:srcdoc'||baseArg==='about:blank'||baseArg.indexOf('about:srcdoc')===0)){baseArg=document.baseURI;}return arguments.length>1?new NativeURL(u,baseArg):new NativeURL(u);};SafeURL.prototype=NativeURL.prototype;SafeURL.createObjectURL=NativeURL.createObjectURL?NativeURL.createObjectURL.bind(NativeURL):undefined;SafeURL.revokeObjectURL=NativeURL.revokeObjectURL?NativeURL.revokeObjectURL.bind(NativeURL):undefined;SafeURL.canParse=NativeURL.canParse?NativeURL.canParse.bind(NativeURL):undefined;window.URL=SafeURL;}}catch(_){}` +
    `try{var origPush=history.pushState.bind(history);history.pushState=function(s,t,u){try{return origPush(s,t,u);}catch(_){}};}catch(_){}` +
    `try{var origReplace=history.replaceState.bind(history);history.replaceState=function(s,t,u){try{return origReplace(s,t,u);}catch(_){}};}catch(_){}` +
    `try{window.open=function(u){if(typeof u==='string'&&u){try{postToHost({channel:'supremeai-browser',type:'navigate',href:new URL(u,document.baseURI).toString()});}catch(_){}}return null;};}catch(_){}` +
    `var pendingRpc=Object.create(null);var rpcSeq=0;` +
    `window.addEventListener('message',function(ev){` +
    `if(_hostOrigin&&ev.origin&&ev.origin!==_hostOrigin)return;` +
    `var d=ev&&ev.data;if(!d||d.channel!=='supremeai-browser-host'||d.type!=='proxy-rpc-response')return;` +
    `var entry=pendingRpc[d.requestId];if(!entry)return;` +
    `delete pendingRpc[d.requestId];clearTimeout(entry.timer);` +
    `if(d.error){entry.reject(new Error(d.error));}else{entry.resolve(d);}` +
    `});` +
    `function sendProxyRpc(url,method,headers,body){` +
    `return new Promise(function(resolve,reject){` +
    `var id='rpc_'+(++rpcSeq)+'_'+Date.now();` +
    `var timer=setTimeout(function(){if(pendingRpc[id]){delete pendingRpc[id];reject(new Error('Proxy RPC timeout'));}},20000);` +
    `pendingRpc[id]={resolve:resolve,reject:reject,timer:timer};` +
    `postToHost({channel:'supremeai-browser',type:'proxy-rpc',requestId:id,url:url,method:method||'GET',headers:headers||{},body:body});` +
    `});` +
    `}` +
    `var imgRetryCount=0;` +
    `document.addEventListener('error',function(ev){` +
    `var el=ev&&ev.target;if(!el||el.tagName!=='IMG')return;` +
    `if(imgRetryCount>=24||(el.dataset&&el.dataset.proxyImgRetried))return;` +
    `var rawSrc=el.getAttribute('src')||el.currentSrc||'';` +
    `if(!rawSrc||rawSrc.startsWith('data:')||rawSrc.startsWith('blob:'))return;` +
    `if(el.dataset)el.dataset.proxyImgRetried='1';` +
    `imgRetryCount++;` +
    `try{` +
    `var resolvedImg=new URL(rawSrc.startsWith('//')?'https:'+rawSrc:rawSrc,document.baseURI).toString();` +
    `if(!resolvedImg.startsWith('http://')&&!resolvedImg.startsWith('https://'))return;` +
    `sendProxyRpc(resolvedImg,'GET',{Accept:'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'}).then(function(res){` +
    `if(res&&res.dataUrl){el.removeAttribute('srcset');el.src=res.dataUrl;}` +
    `}).catch(function(){});` +
    `}catch(_){}` +
    `},true);` +
    `function normalizeHeadersObj(h){var out={};if(!h)return out;if(typeof Headers!=='undefined'&&h instanceof Headers){h.forEach(function(v,k){out[k]=v;});return out;}if(Array.isArray(h)){h.forEach(function(p){if(p&&p.length>=2)out[String(p[0])]=String(p[1]);});return out;}if(typeof h==='object'){Object.keys(h).forEach(function(k){out[k]=String(h[k]);});}return out;}` +
    `var origFetch=typeof window.fetch==='function'?window.fetch.bind(window):null;` +
    `window.fetch=function(input,init){` +
    `try{` +
    `var rawUrl=typeof input==='string'?input:(input&&typeof input==='object'?(input.href||input.url||''):'');` +
    `if(!rawUrl||rawUrl.startsWith('data:')||rawUrl.startsWith('blob:')||rawUrl.startsWith('about:')){return origFetch?origFetch(input,init):Promise.reject(new Error('Fetch unavailable'));}` +
    `var resolved=new URL(rawUrl,document.baseURI).toString();` +
    `var method=(init&&init.method)||(input&&typeof input==='object'&&input.method)||'GET';` +
    `var hdrs=Object.assign({},input&&typeof input==='object'&&input.headers?normalizeHeadersObj(input.headers):{},init&&init.headers?normalizeHeadersObj(init.headers):{});` +
    `var readBody=function(){` +
    `if(init&&init.body!==undefined&&init.body!==null){` +
    `if(typeof init.body==='string')return Promise.resolve(init.body);` +
    `if(typeof URLSearchParams!=='undefined'&&init.body instanceof URLSearchParams){if(!hdrs['Content-Type']&&!hdrs['content-type'])hdrs['Content-Type']='application/x-www-form-urlencoded;charset=UTF-8';return Promise.resolve(init.body.toString());}` +
    `if(typeof FormData!=='undefined'&&init.body instanceof FormData){var usp=new URLSearchParams();init.body.forEach(function(v,k){if(typeof v==='string')usp.append(k,v);});if(!hdrs['Content-Type']&&!hdrs['content-type'])hdrs['Content-Type']='application/x-www-form-urlencoded;charset=UTF-8';return Promise.resolve(usp.toString());}` +
    `try{return Promise.resolve(String(init.body));}catch(_){return Promise.resolve(undefined);}` +
    `}` +
    `if(input&&typeof input==='object'&&typeof input.clone==='function'&&method.toUpperCase()!=='GET'&&method.toUpperCase()!=='HEAD'){return input.clone().text().catch(function(){return undefined;});}` +
    `return Promise.resolve(undefined);` +
    `};` +
    `return readBody().then(function(bodyStr){` +
    `return sendProxyRpc(resolved,String(method).toUpperCase(),hdrs,bodyStr).then(function(res){` +
    `var respHeaders=new Headers(res.headers||{});` +
    `var status=typeof res.status==='number'?res.status:200;` +
    `var bodyPayload=(status===204||status===205||status===304)?null:(res.body||'');` +
    `return new Response(bodyPayload,{status:status,statusText:res.statusText||'OK',headers:respHeaders});` +
    `});` +
    `});` +
    `}catch(_){return origFetch?origFetch(input,init):Promise.reject(new Error('Fetch proxy error'));}` +
    `};` +
    `var OrigXHR=window.XMLHttpRequest;` +
    `if(OrigXHR){` +
    `var ProxyXHR=function(){` +
    `this._method='GET';this._url='';this._headers={};this._listeners={};` +
    `this.readyState=0;this.status=0;this.statusText='';this.responseText='';this.response='';this.responseURL='';this.responseType='';` +
    `this._respHeaders={};this._native=null;` +
    `};` +
    `ProxyXHR.UNSENT=0;ProxyXHR.OPENED=1;ProxyXHR.HEADERS_RECEIVED=2;ProxyXHR.LOADING=3;ProxyXHR.DONE=4;` +
    `ProxyXHR.prototype.addEventListener=function(type,cb){if(this._native){this._native.addEventListener(type,cb);return;}if(!this._listeners[type])this._listeners[type]=[];this._listeners[type].push(cb);};` +
    `ProxyXHR.prototype.removeEventListener=function(type,cb){if(this._native){this._native.removeEventListener(type,cb);return;}if(!this._listeners[type])return;this._listeners[type]=this._listeners[type].filter(function(f){return f!==cb;});};` +
    `ProxyXHR.prototype._emit=function(type){var ev={type:type,target:this,currentTarget:this};var prop=this['on'+type];if(typeof prop==='function'){try{prop.call(this,ev);}catch(_){}}var list=this._listeners[type]||[];for(var i=0;i<list.length;i++){try{list[i].call(this,ev);}catch(_){}}};` +
    `ProxyXHR.prototype.open=function(method,url,async){` +
    `var raw=String(url||'');` +
    `if(raw.startsWith('data:')||raw.startsWith('blob:')){this._native=new OrigXHR();this._native.open(method,raw,async!==false);return;}` +
    `this._method=String(method||'GET').toUpperCase();` +
    `try{this._url=new URL(raw,document.baseURI).toString();}catch(_){this._url=raw;}` +
    `this.readyState=1;this._emit('readystatechange');` +
    `};` +
    `ProxyXHR.prototype.setRequestHeader=function(k,v){if(this._native){this._native.setRequestHeader(k,v);return;}this._headers[String(k)]=String(v);};` +
    `ProxyXHR.prototype.getResponseHeader=function(k){if(this._native)return this._native.getResponseHeader(k);var target=String(k||'').toLowerCase();var keys=Object.keys(this._respHeaders);for(var i=0;i<keys.length;i++){if(keys[i].toLowerCase()===target)return this._respHeaders[keys[i]];}return null;};` +
    `ProxyXHR.prototype.getAllResponseHeaders=function(){if(this._native)return this._native.getAllResponseHeaders();return Object.keys(this._respHeaders).map(function(k){return k+': '+this._respHeaders[k];}.bind(this)).join('\\r\\n');};` +
    `ProxyXHR.prototype.abort=function(){if(this._native){this._native.abort();return;}this.readyState=0;this._emit('abort');};` +
    `ProxyXHR.prototype.send=function(body){` +
    `if(this._native){this._native.send(body);return;}` +
    `var self=this;var payload=undefined;` +
    `if(body!==undefined&&body!==null){` +
    `if(typeof body==='string')payload=body;` +
    `else if(typeof URLSearchParams!=='undefined'&&body instanceof URLSearchParams){payload=body.toString();if(!self._headers['Content-Type']&&!self._headers['content-type'])self._headers['Content-Type']='application/x-www-form-urlencoded;charset=UTF-8';}` +
    `else if(typeof FormData!=='undefined'&&body instanceof FormData){var usp=new URLSearchParams();body.forEach(function(v,k){if(typeof v==='string')usp.append(k,v);});payload=usp.toString();if(!self._headers['Content-Type']&&!self._headers['content-type'])self._headers['Content-Type']='application/x-www-form-urlencoded;charset=UTF-8';}` +
    `else{try{payload=String(body);}catch(_){}}` +
    `}` +
    `sendProxyRpc(self._url,self._method,self._headers,payload).then(function(res){` +
    `self.status=typeof res.status==='number'?res.status:200;` +
    `self.statusText=res.statusText||'OK';` +
    `self.responseURL=res.finalUrl||self._url;` +
    `self._respHeaders=res.headers||{};` +
    `var text=typeof res.body==='string'?res.body:'';` +
    `self.responseText=text;` +
    `if(self.responseType==='json'){try{self.response=JSON.parse(text);}catch(_){self.response=null;}}else{self.response=text;}` +
    `self.readyState=2;self._emit('readystatechange');` +
    `self.readyState=3;self._emit('readystatechange');` +
    `self.readyState=4;self._emit('readystatechange');self._emit('load');self._emit('loadend');` +
    `}).catch(function(){` +
    `self.status=0;self.readyState=4;self._emit('readystatechange');self._emit('error');self._emit('loadend');` +
    `});` +
    `};` +
    `window.XMLHttpRequest=ProxyXHR;` +
    `}` +
    `})();</script>`;

  const bodyInject =
    `<script>(function(){` +
    postToHostHelper +
    `function findUsernameForPw(pwEl,scope){var root=scope||document;var list=root.querySelectorAll('input[autocomplete="username"],input[type="email"],input[name*="user" i],input[name*="email" i],input[name*="login" i],input[type="text"]');for(var i=0;i<list.length;i++){if(list[i]!==pwEl&&list[i].value&&list[i].value.trim())return list[i].value.trim();}return '';}` +
    `var lastEmitSig='';var lastEmitAt=0;` +
    `function emitSubmittedLogin(scope){try{var root=scope||document;var pw=root.querySelector('input[type="password"]');if(!pw||!pw.value)return;var u=findUsernameForPw(pw,root);if(!u)return;var dom='';try{dom=new URL(document.baseURI).hostname;}catch(_){}var sig=dom+'|'+u+'|'+pw.value;var now=Date.now();if(sig===lastEmitSig&&now-lastEmitAt<800)return;lastEmitSig=sig;lastEmitAt=now;postToHost({channel:'supremeai-browser',type:'login-credentials-submitted',domain:dom,username:u,password:pw.value});}catch(_){}}` +
    `function hydrateLazyImages(){try{var imgs=document.querySelectorAll('img[data-src],img[data-original],img[data-lazy-src]');for(var i=0;i<imgs.length;i++){var img=imgs[i];var cur=img.getAttribute('src')||'';if(!cur||cur==='about:blank'||cur.startsWith('data:image/')){var lazy=img.getAttribute('data-src')||img.getAttribute('data-original')||img.getAttribute('data-lazy-src')||'';if(lazy){img.src=new URL(lazy.startsWith('//')?'https:'+lazy:lazy,document.baseURI).toString();}}}}catch(_){}}` +
    `document.addEventListener('click',function(ev){` +
    `var subBtn=ev.target&&ev.target.closest?ev.target.closest('button,input[type="submit"]'):null;` +
    `if(subBtn){var bf=subBtn.form||(subBtn.closest?subBtn.closest('form'):null);emitSubmittedLogin(bf||document);}` +
    `var el=ev.target&&ev.target.closest?ev.target.closest('a[href]'):null;` +
    `if(!el)return;` +
    `var href=el.getAttribute('href')||'';` +
    `if(!href||href.startsWith('#')||href.startsWith('javascript:')||href.startsWith('mailto:')||href.startsWith('tel:'))return;` +
    `ev.preventDefault();` +
    `try{` +
    `var resolvedUrl=new URL(href,document.baseURI);` +
    `if(resolvedUrl.hostname.indexOf('duckduckgo.com')!==-1&&resolvedUrl.searchParams.get('uddg')){resolvedUrl=new URL(resolvedUrl.searchParams.get('uddg'));}` +
    `postToHost({channel:'supremeai-browser',type:'navigate',href:resolvedUrl.toString()});` +
    `}catch(_){}` +
    `},true);` +
    `document.addEventListener('submit',function(ev){` +
    `var form=ev.target;if(!form)return;` +
    `emitSubmittedLogin(form);` +
    `ev.preventDefault();` +
    `var method=(form.getAttribute('method')||form.method||'get').toLowerCase();` +
    `try{` +
    `var rawAction=form.getAttribute('action')||document.baseURI;` +
    `var u=new URL(rawAction,document.baseURI);` +
    `var fd=new FormData(form);` +
    `if(method==='get'){` +
    `fd.forEach(function(v,k){if(typeof v==='string')u.searchParams.set(k,v);});` +
    `postToHost({channel:'supremeai-browser',type:'navigate',href:u.toString()});` +
    `}else{` +
    `var enc=(form.getAttribute('enctype')||'application/x-www-form-urlencoded').toLowerCase();` +
    `var usp=new URLSearchParams();fd.forEach(function(v,k){if(typeof v==='string')usp.append(k,v);});` +
    `var payload=usp.toString();var ctype='application/x-www-form-urlencoded;charset=UTF-8';` +
    `if(enc==='application/json'){var obj={};fd.forEach(function(v,k){if(typeof v==='string')obj[k]=v;});payload=JSON.stringify(obj);ctype='application/json';}` +
    `postToHost({channel:'supremeai-browser',type:'submit-form',action:u.toString(),method:method.toUpperCase(),contentType:ctype,body:payload});` +
    `}` +
    `}catch(_){}` +
    `},true);` +
    `function scanLoginForm(){try{var pw=document.querySelector('input[type="password"]');if(pw){postToHost({channel:'supremeai-browser',type:'login-form-detected',hasPassword:true});}}catch(_){}}` +
    `function emitLiveCookies(){try{if(document.cookie){postToHost({channel:'supremeai-browser',type:'cookies-captured',cookies:document.cookie});}}catch(_){}}` +
    `if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',function(){scanLoginForm();emitLiveCookies();hydrateLazyImages();});}else{scanLoginForm();emitLiveCookies();hydrateLazyImages();}` +
    `document.addEventListener('focusin',function(ev){var t=ev.target;if(!t||t.tagName!=='INPUT')return;var tp=(t.type||'text').toLowerCase();if(tp==='password'||tp==='email'||tp==='text'){scanLoginForm();}},true);` +
    `function applyAutofill(d){` +
    `if(!d||d.channel!=='supremeai-browser-host'||d.type!=='autofill-credentials')return;` +
    `try{` +
    `var setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value');` +
    `var setVal=function(el,v){if(!el||typeof v!=='string')return;if(setter&&setter.set){setter.set.call(el,v);}else{el.value=v;}el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};` +
    `var pwEl=document.querySelector('input[type="password"]');` +
    `var userEl=document.querySelector('input[autocomplete="username"],input[type="email"],input[name*="user" i],input[name*="email" i],input[name*="login" i],input[type="text"]');` +
    `var count=0;` +
    `if(userEl&&d.username){setVal(userEl,d.username);count++;}` +
    `if(pwEl&&d.password){setVal(pwEl,d.password);count++;pwEl.focus();}` +
    `postToHost({channel:'supremeai-browser',type:'autofill-applied',filledFields:count});` +
    `}catch(_){}` +
    `}` +
    `window.addEventListener('message',function(ev){` +
    `if(_hostOrigin&&ev.origin&&ev.origin!==_hostOrigin)return;` +
    `var d=ev&&ev.data;if(!d||d.channel!=='supremeai-browser-host')return;` +
    `if(d.type==='autofill-channel-init'&&ev.ports&&ev.ports[0]){` +
    `ev.ports[0].onmessage=function(pe){applyAutofill(pe&&pe.data);};return;}` +
    `applyAutofill(d);` +
    `});` +
    `})();</script>`;

  return { headInject, bodyInject };
}

export function processProxiedHtml(
  rawBody: string,
  finalUrl: string,
  fallbackHost: string,
  parentOrigin?: string | null
): {
  title: string;
  html: string;
  extractedLinks: Array<{ href: string; text: string }>;
  textPreview: string;
} {
  const titleMatch = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeBasicEntities(titleMatch[1]) : fallbackHost;

  const linkMatches = [...rawBody.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const extractedLinks = linkMatches
    .slice(0, 28)
    .map((m) => {
      let resolvedHref = m[1];
      try {
        resolvedHref = new URL(m[1], finalUrl).toString();
      } catch {
        // Keep raw href fallback
      }
      return {
        href: resolvedHref,
        text: decodeBasicEntities(stripHtmlTags(m[2])) || m[1],
      };
    })
    .filter((l) => l.text.length > 0 && isSafeNavigableHref(l.href));

  const { headInject, bodyInject } = buildSrcdocRuntimeShims(finalUrl, parentOrigin);
  let cleanHtml = rawBody
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv=["']?refresh["']?[^>]*>/gi, '')
    // বাংলা মন্তব্য: srcDoc-এ Origin: null থাকায় link/script ট্যাগের crossorigin ও integrity বাদ দিয়ে রিসোর্স লোড সচল রাখা হচ্ছে
    .replace(/<(link|script)\b[^>]*>/gi, (tag) =>
      tag
        .replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')
        .replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    )
    // বাংলা মন্তব্য: প্রোটোকল-রিলেটিভ // URL গুলো https:// এ রূপান্তর যাতে about:srcdoc-এ না ভাঙে
    .replace(/(\b(?:src|href|poster)\s*=\s*["'])\/\//gi, '$1https://')
    .replace(/(\bsrcset\s*=\s*["'])([^"']+)(["'])/gi, (_m, p1: string, val: string, p3: string) => {
      const fixed = val.replace(/(^|,\s*)\/\//g, '$1https://');
      return `${p1}${fixed}${p3}`;
    });

  if (/<head[^>]*>/i.test(cleanHtml)) {
    cleanHtml = cleanHtml.replace(/<head([^>]*)>/i, `<head$1>${headInject}`);
  } else if (/<html[^>]*>/i.test(cleanHtml)) {
    cleanHtml = cleanHtml.replace(/<html([^>]*)>/i, `<html$1><head>${headInject}</head>`);
  } else {
    cleanHtml = `<!doctype html><html><head>${headInject}</head><body>${cleanHtml}</body></html>`;
  }

  if (/<\/body>/i.test(cleanHtml)) {
    cleanHtml = cleanHtml.replace(/<\/body>/i, `${bodyInject}</body>`);
  } else {
    cleanHtml = `${cleanHtml}${bodyInject}`;
  }

  const textPreview = stripHtmlTags(
    rawBody
      .replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style\b[^>]*>/gi, ' '),
    ' '
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 800);

  return {
    title,
    html: cleanHtml,
    extractedLinks,
    textPreview,
  };
}
