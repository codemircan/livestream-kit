import { describe, expect, it } from 'vitest';
import { isHealthResponse } from '@livestream-kit/shared';

describe('health response', () => {
  it('recognizes the API liveness response', () => {
    expect(isHealthResponse({ status: 'ok' })).toBe(true);
  });

  it.each([null, 'ok', {}, { status: 'error' }])('rejects invalid data %j', (input) => {
    expect(isHealthResponse(input)).toBe(false);
  });
});
