export interface HighlightPart {
  matched: boolean;
  text: string;
}

/** Decodes the HTML entities Lucene's passage formatter emits for raw text. */
function decodeEntities(text: string): string {
  return text
    .replaceAll(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replaceAll(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

/**
 * Splits a retrieval fragment into plain/highlighted parts for text
 * rendering (never v-html, so document markup stays inert).
 *
 * The backend highlight is a Lucene passage: matched terms are wrapped in
 * literal `<b>…</b>` and the surrounding text is HTML-escaped. Those tags
 * are parsed into matched parts and entities decoded back to plain text;
 * stray/unpaired `<b>` tags are stripped so they never leak into the UI.
 * Without backend tags (e.g. vector-only hits showing raw content), query
 * terms are matched locally instead: Chinese per character, other terms
 * per word.
 */
export function highlightedParts(
  content: string,
  query: string,
): HighlightPart[] {
  if (!content) return [];

  if (/<\/?b\s*>/i.test(content)) {
    const parts: HighlightPart[] = [];
    const pattern = /<b\s*>(.*?)<\/b\s*>/gis;
    let cursor = 0;
    for (const match of content.matchAll(pattern)) {
      const index = match.index ?? cursor;
      const before = content
        .slice(cursor, index)
        .replaceAll(/<\/?b\s*>/gi, '');
      if (before)
        parts.push({ matched: false, text: decodeEntities(before) });
      if (match[1])
        parts.push({ matched: true, text: decodeEntities(match[1]) });
      cursor = index + match[0].length;
    }
    const tail = content.slice(cursor).replaceAll(/<\/?b\s*>/gi, '');
    if (tail) parts.push({ matched: false, text: decodeEntities(tail) });
    return parts;
  }

  const terms: string[] = [];
  for (const item of query.trim().split(/\s+/).filter(Boolean)) {
    if (/[\u4e00-\u9fff]/.test(item)) terms.push(...item.split(''));
    else terms.push(item);
  }
  if (terms.length === 0) return [{ matched: false, text: content }];

  const pattern = new RegExp(
    terms
      .map((term) => term.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`))
      .join('|'),
    'gi',
  );
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const match of content.matchAll(pattern)) {
    const index = match.index ?? cursor;
    if (index > cursor) {
      parts.push({ matched: false, text: content.slice(cursor, index) });
    }
    parts.push({ matched: true, text: match[0] });
    cursor = index + match[0].length;
  }
  if (cursor < content.length) {
    parts.push({ matched: false, text: content.slice(cursor) });
  }
  return parts;
}
