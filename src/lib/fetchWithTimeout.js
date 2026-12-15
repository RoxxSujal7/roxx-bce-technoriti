export const DEFAULT_FETCH_TIMEOUT_MS = 15000;

/**
 * Executes fetchFn with an AbortController timeout, preserving any caller signal
 * and tagging timed-out aborts with err.code = 'TIMEOUT'.
 */
export async function fetchWithTimeout(fetchFn, input, init = {}, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
  const canAbort =
    typeof AbortController === 'function' &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0;

  if (!canAbort) {
    return await fetchFn(input, init);
  }

  const controller = new AbortController();
  let timedOut = false;
  const callerSignal = init?.signal;

  if (callerSignal?.aborted) {
    controller.abort(callerSignal.reason);
  }

  const onCallerAbort = () => controller.abort(callerSignal?.reason);
  if (callerSignal && typeof callerSignal.addEventListener === 'function') {
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchFn(input, { ...init, signal: controller.signal });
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
