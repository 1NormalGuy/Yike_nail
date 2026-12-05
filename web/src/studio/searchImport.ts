const noteSites = new Set(['xiaohongshu.com', 'www.xiaohongshu.com', 'rednote.com', 'www.rednote.com']);
const notePath = /^\/(?:explore|discovery\/item|search_result)\/([a-f0-9]{24})\/?$/i;

function siteUrl(value: string, base?: URL) {
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' && noteSites.has(url.hostname) && !url.port && !url.username && !url.password) {
      return url;
    }
  } catch {
    return undefined;
  }
}

export function searchPageUrl(value: string) {
  const url = siteUrl(value.trim());
  return url && /^\/search_result\/?$/.test(url.pathname) ? url : undefined;
}

export function copiedNoteLinks(html: string, base?: URL) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const notes = new Map<string, URL>();
  for (const anchor of template.content.querySelectorAll('a[href]')) {
    const url = siteUrl(anchor.getAttribute('href') || '', base);
    if (!url) continue;
    const id = notePath.exec(url.pathname)?.[1].toLowerCase();
    if (!id) continue;
    url.hash = '';
    const previous = notes.get(id);
    if (!previous || (!previous.searchParams.get('xsec_token') && url.searchParams.get('xsec_token'))) {
      notes.set(id, url);
    }
  }
  return Array.from(notes.values(), url => url.href);
}
