export const MAX_JS_BUNDLE_BYTES = 2 * 1024 * 1024;

export function assertJsBundleBudget(totalBytes: number): void {
  if (totalBytes > MAX_JS_BUNDLE_BYTES) {
    throw new Error(
      `JavaScript bundle budget exceeded: ${totalBytes} bytes > ${MAX_JS_BUNDLE_BYTES} bytes`,
    );
  }
}
