import { describe, expect, it } from 'vitest';

import { buildUsageWsUrl, isUsageEvent } from '../use-usage-realtime';

describe('usage realtime websocket', () => {
  it('builds wss url with bearer token query for handshake auth', () => {
    expect(
      buildUsageWsUrl({ host: 'example.com', protocol: 'https:' }, 'tok'),
    ).toBe('wss://example.com/ws/usage?Authorization=Bearer%20tok');
    expect(buildUsageWsUrl({ host: 'localhost:9000', protocol: 'http:' }, null)).toBe(
      'ws://localhost:9000/ws/usage',
    );
  });

  it('recognizes backend usage event types only', () => {
    expect(isUsageEvent('{"type":"USAGE_RECORD","data":{}}')).toBe(true);
    expect(isUsageEvent('{"type":"EMBEDDING_USAGE_RECORD"}')).toBe(true);
    expect(isUsageEvent('{"type":"USAGE_DAILY_AGGREGATE"}')).toBe(true);
    expect(isUsageEvent('{"type":"OTHER"}')).toBe(false);
    expect(isUsageEvent('not-json')).toBe(false);
    expect(isUsageEvent(null)).toBe(false);
  });
});
