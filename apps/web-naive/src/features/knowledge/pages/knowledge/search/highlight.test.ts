import { describe, expect, it } from 'vitest';

import { highlightedParts } from './highlight';

describe('highlightedParts', () => {
  it('parses backend <b> highlight tags into matched parts', () => {
    const parts = highlightedParts(
      '新员工申请<b>生产环境</b>权限需先审批，<b>生产环境</b>账号次日开通',
      '生产环境权限',
    );
    expect(parts).toEqual([
      { matched: false, text: '新员工申请' },
      { matched: true, text: '生产环境' },
      { matched: false, text: '权限需先审批，' },
      { matched: true, text: '生产环境' },
      { matched: false, text: '账号次日开通' },
    ]);
    expect(parts.map((part) => part.text).join('')).not.toContain('<b>');
  });

  it('decodes Lucene-escaped entities back to plain text', () => {
    const parts = highlightedParts(
      'a &lt; b &amp;&amp; <b>c &gt; d</b> &quot;e&quot;',
      'c',
    );
    expect(parts).toEqual([
      { matched: false, text: 'a < b && ' },
      { matched: true, text: 'c > d' },
      { matched: false, text: ' "e"' },
    ]);
  });

  it('keeps document markup as inert text parts, never as tags', () => {
    const parts = highlightedParts(
      '&lt;script&gt;alert(1)&lt;/script&gt;<b>命中</b>',
      '命中',
    );
    expect(parts[0]).toEqual({
      matched: false,
      text: '<script>alert(1)</script>',
    });
    expect(parts[1]).toEqual({ matched: true, text: '命中' });
  });

  it('strips stray unpaired <b> tags instead of leaking them', () => {
    expect(highlightedParts('前<b>后</b>尾<b>残', '后')).toEqual([
      { matched: false, text: '前' },
      { matched: true, text: '后' },
      { matched: false, text: '尾残' },
    ]);
    expect(highlightedParts('只有</b>闭合', 'x')).toEqual([
      { matched: false, text: '只有闭合' },
    ]);
  });

  it('falls back to local query matching without backend tags', () => {
    expect(highlightedParts('生产环境权限申请', '权限')).toEqual([
      { matched: false, text: '生产环境' },
      { matched: true, text: '权' },
      { matched: true, text: '限' },
      { matched: false, text: '申请' },
    ]);
    expect(highlightedParts('Hello World hello', 'hello')).toEqual([
      { matched: true, text: 'Hello' },
      { matched: false, text: ' World ' },
      { matched: true, text: 'hello' },
    ]);
    expect(highlightedParts('plain', '')).toEqual([
      { matched: false, text: 'plain' },
    ]);
    expect(highlightedParts('', 'x')).toEqual([]);
  });
});
