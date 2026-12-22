import { describe, expect, it } from 'vitest';

import { sanitizeRedirectPath } from '../redirect';

const FALLBACK = '/workbench/overview';

describe('sanitizeRedirectPath', () => {
  it('accepts in-site relative paths', () => {
    expect(sanitizeRedirectPath('/knowledge-center/spaces', FALLBACK)).toBe(
      '/knowledge-center/spaces',
    );
    expect(
      sanitizeRedirectPath(
        encodeURIComponent('/education-center/exams?id=1'),
        FALLBACK,
      ),
    ).toBe('/education-center/exams?id=1');
  });

  it('rejects external and protocol-relative targets', () => {
    for (const evil of [
      'https://evil.com',
      '//evil.com',
      '/\\evil.com',
      '\\\\evil.com',
      'javascript:alert(1)',
      encodeURIComponent('//evil.com'),
      '%252f%252fevil.com',
      '',
      null,
      undefined,
    ]) {
      expect(sanitizeRedirectPath(evil, FALLBACK)).toBe(FALLBACK);
    }
  });

  it('rejects malformed encoding', () => {
    expect(sanitizeRedirectPath('%E0%A4%A', FALLBACK)).toBe(FALLBACK);
  });
});
