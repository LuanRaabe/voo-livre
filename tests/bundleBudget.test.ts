import { describe, expect, test } from 'bun:test';
import { assertJsBundleBudget, MAX_JS_BUNDLE_BYTES } from '../tools/bundleBudget';

describe('JavaScript bundle budget', () => {
  test('accepts a bundle at the configured limit', () => {
    expect(() => assertJsBundleBudget(MAX_JS_BUNDLE_BYTES)).not.toThrow();
  });

  test('rejects a bundle over the configured limit with its measured size', () => {
    expect(() => assertJsBundleBudget(MAX_JS_BUNDLE_BYTES + 1))
      .toThrow(`${MAX_JS_BUNDLE_BYTES + 1} bytes > ${MAX_JS_BUNDLE_BYTES} bytes`);
  });
});
