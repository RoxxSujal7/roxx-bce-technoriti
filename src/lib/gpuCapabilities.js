const SOFTWARE_RENDERER_PATTERN =
  /swiftshader|subzero|llvmpipe|softpipe|lavapipe|software rasterizer|microsoft basic render|mesa offscreen|apple software|webgl software/i;

function safeIsJsdom() {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.userAgent === 'string' &&
    /jsdom/i.test(navigator.userAgent)
  );
}

function getForcedFallbackOverride() {
  if (typeof window === 'undefined') return null;
  if (window.__TECHNORITI_FORCE_STATIC_FALLBACK__ === true) return true;
  if (window.__TECHNORITI_FORCE_STATIC_FALLBACK__ === false) return false;
  return null;
}

function releaseProbeContext(gl) {
  if (!gl || typeof gl.getExtension !== 'function') return;
  try {
    gl.getExtension('WEBGL_lose_context')?.loseContext?.();
  } catch {
    // Ignore cleanup errors on synthetic or restricted WebGL contexts.
  }
}

/**
 * Probes whether hardware-accelerated WebGL is available.
 * Chromium with "Use graphics acceleration when available" disabled falls back
 * to SwiftShader software rasterization and returns null when
 * `failIfMajorPerformanceCaveat: true` is requested.
 */
export function probeHardwareWebGL() {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return { supported: true, hardware: true, software: false, renderer: 'ssr' };
  }

  if (safeIsJsdom()) {
    return { supported: true, hardware: true, software: false, renderer: 'jsdom' };
  }

  let canvas;
  try {
    canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
  } catch {
    return { supported: false, hardware: false, software: true, renderer: 'no-canvas' };
  }

  if (!canvas || typeof canvas.getContext !== 'function') {
    return { supported: false, hardware: false, software: true, renderer: 'no-canvas' };
  }

  const strictAttrs = {
    failIfMajorPerformanceCaveat: true,
    antialias: false,
    depth: false,
    stencil: false,
  };

  let strictGl = null;
  try {
    strictGl =
      canvas.getContext('webgl2', strictAttrs) ||
      canvas.getContext('webgl', strictAttrs) ||
      canvas.getContext('experimental-webgl', strictAttrs);
  } catch {
    strictGl = null;
  }

  if (strictGl) {
    let renderer = '';
    try {
      const debugInfo = strictGl.getExtension?.('WEBGL_debug_renderer_info');
      const unmasked = debugInfo
        ? strictGl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
        : '';
      const rawRenderer = strictGl.getParameter(strictGl.RENDERER);
      renderer = String(unmasked || rawRenderer || '');
    } catch {
      renderer = '';
    }
    releaseProbeContext(strictGl);

    const isSoftware = SOFTWARE_RENDERER_PATTERN.test(renderer);
    return {
      supported: true,
      hardware: !isSoftware,
      software: isSoftware,
      renderer: renderer || 'hardware-webgl',
    };
  }

  // Strict probe failed: check whether WebGL exists at all (software fallback vs disabled).
  let fallbackGl = null;
  try {
    fallbackGl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
  } catch {
    fallbackGl = null;
  }

  let fallbackRenderer = '';
  if (fallbackGl) {
    try {
      const debugInfo = fallbackGl.getExtension?.('WEBGL_debug_renderer_info');
      const unmasked = debugInfo
        ? fallbackGl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
        : '';
      fallbackRenderer = String(unmasked || fallbackGl.getParameter(fallbackGl.RENDERER) || '');
    } catch {
      fallbackRenderer = '';
    }
    releaseProbeContext(fallbackGl);
    return {
      supported: true,
      hardware: false,
      software: true,
      renderer: fallbackRenderer || 'software-webgl',
    };
  }

  return {
    supported: false,
    hardware: false,
    software: true,
    renderer: 'webgl-unavailable',
  };
}

/**
 * Evaluates GPU acceleration, software rendering, data saver, and extreme
 * low-end hardware signals to decide if static image/CSS fallbacks should
 * replace heavy WebGL, 3D shaders, and looping video backgrounds.
 */
export function detectGpuSupport() {
  const forced = getForcedFallbackOverride();
  if (forced === true) {
    return {
      hasHardwareGpu: false,
      isSoftwareRenderer: true,
      isLowEndDevice: true,
      shouldUseStaticFallback: true,
      reason: 'forced-fallback',
    };
  }
  if (forced === false) {
    return {
      hasHardwareGpu: true,
      isSoftwareRenderer: false,
      isLowEndDevice: false,
      shouldUseStaticFallback: false,
      reason: 'forced-gpu',
    };
  }

  if (typeof window === 'undefined' || typeof document === 'undefined' || safeIsJsdom()) {
    return {
      hasHardwareGpu: true,
      isSoftwareRenderer: false,
      isLowEndDevice: false,
      shouldUseStaticFallback: false,
      reason: safeIsJsdom() ? 'jsdom' : 'ssr',
    };
  }

  const probe = probeHardwareWebGL();
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
  const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
  const saveData = Boolean(nav.connection && nav.connection.saveData);
  const isLowEndDevice = cores <= 2 || memory <= 2 || saveData;

  const shouldUseStaticFallback = !probe.hardware || probe.software || isLowEndDevice;

  let reason = 'hardware-gpu';
  if (!probe.supported) reason = 'webgl-unavailable';
  else if (!probe.hardware || probe.software) reason = `software-renderer:${probe.renderer}`;
  else if (saveData) reason = 'save-data';
  else if (isLowEndDevice) reason = 'low-end-hardware';

  return {
    hasHardwareGpu: probe.hardware,
    isSoftwareRenderer: probe.software,
    isLowEndDevice,
    shouldUseStaticFallback,
    reason,
  };
}
