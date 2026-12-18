export const DEFAULT_FETCH_TIMEOUT_MS = 15000;

/**
 * Executes fetchFn with an AbortController timeout, preserving any caller or Request signal
 * and tagging timed-out aborts with err.code = 'TIMEOUT'.
 */
export async function fetchWithTimeout(fetchFn, input, init = {}, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
  if (typeof fetchFn !== 'function') {
    throw new TypeError('fetchFn must be a function.');
  }

  const safeInit = init && typeof init === 'object' ? init : {};
  const callerSignal =
    safeInit.signal ||
    (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined);

  if (callerSignal?.aborted) {
    const controller = new AbortController();
    controller.abort(callerSignal.reason);
    return await fetchFn(input, { ...safeInit, signal: controller.signal });
  }

  const canAbort =
    typeof AbortController === 'function' &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0;

  if (!canAbort) {
    return await fetchFn(input, safeInit);
  }

  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => controller.abort(callerSignal?.reason);
  if (callerSignal && typeof callerSignal.addEventListener === 'function') {
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    if (controller.signal.aborted) return;
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchFn(input, { ...safeInit, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error('Request timed out. Please try again.');
      timeoutErr.name = 'AbortError';
      timeoutErr.code = 'TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    if (callerSignal && typeof callerSignal.removeEventListener === 'function') {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}
