import { fetchWithTimeout } from "./fetchWithTimeout";

// Load rulebooks via webpack JS chunks and convert to in-memory blob: URLs so
// browser download managers (e.g. IDM) do not intercept .pdf HTTP requests.
export const RULEBOOK_CHUNK_LOADERS: Record<
  string,
  () => Promise<{ default: string }>
> = {
  "/rulebooks/events/CSE_Limited_AI_Hackathon.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-hackathon" */ "../../public/rulebooks/events/CSE_Limited_AI_Hackathon.pdf"
    ),
  "/rulebooks/events/CSE_Code_Chaos.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-code-chaos" */ "../../public/rulebooks/events/CSE_Code_Chaos.pdf"
    ),
  "/rulebooks/events/CSE_Coding_Quiz_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-coding-quiz" */ "../../public/rulebooks/events/CSE_Coding_Quiz_Challenge.pdf"
    ),
  "/rulebooks/events/CSE_Cyber_Security_CTF.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-cyber-ctf" */ "../../public/rulebooks/events/CSE_Cyber_Security_CTF.pdf"
    ),
  "/rulebooks/events/EE_Open_Innovation_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ee-open-innovation" */ "../../public/rulebooks/events/EE_Open_Innovation_Challenge.pdf"
    ),
  "/rulebooks/events/EE_Maze_Solver.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ee-maze-solver" */ "../../public/rulebooks/events/EE_Maze_Solver.pdf"
    ),
  "/rulebooks/events/EE_Hurdlemania.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ee-hurdlemania" */ "../../public/rulebooks/events/EE_Hurdlemania.pdf"
    ),
  "/rulebooks/events/ECE_Line_Follower_RoboRace.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-line-follower" */ "../../public/rulebooks/events/ECE_Line_Follower_RoboRace.pdf"
    ),
  "/rulebooks/events/ECE_Circuit_Innovators_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-circuit-innovators" */ "../../public/rulebooks/events/ECE_Circuit_Innovators_Challenge.pdf"
    ),
  "/rulebooks/events/ECE_MATLAB_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-matlab" */ "../../public/rulebooks/events/ECE_MATLAB_Challenge.pdf"
    ),
  "/rulebooks/events/Mechanical_RoboSoccer.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-robosoccer" */ "../../public/rulebooks/events/Mechanical_RoboSoccer.pdf"
    ),
  "/rulebooks/events/Mechanical_Robo_Sumo.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-robosumo" */ "../../public/rulebooks/events/Mechanical_Robo_Sumo.pdf"
    ),
  "/rulebooks/events/ECE_Robo_War.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-robowar" */ "../../public/rulebooks/events/ECE_Robo_War.pdf"
    ),
  "/rulebooks/events/Civil_Bridge_It.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ce-bridge-it" */ "../../public/rulebooks/events/Civil_Bridge_It.pdf"
    ),
  "/rulebooks/events/Civil_Build_It.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ce-build-it" */ "../../public/rulebooks/events/Civil_Build_It.pdf"
    ),
  "/rulebooks/events/Civil_Seismic_Survivor.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ce-seismic-survivor" */ "../../public/rulebooks/events/Civil_Seismic_Survivor.pdf"
    ),
  "/rulebooks/events/Mechanical_RC_Thrust_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-rc-thrust" */ "../../public/rulebooks/events/Mechanical_RC_Thrust_Challenge.pdf"
    ),
  "/rulebooks/events/Mechanical_SolidWorks_Design_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-solidworks" */ "../../public/rulebooks/events/Mechanical_SolidWorks_Design_Challenge.pdf"
    ),
  "/rulebooks/events/ECE_Quiz_Competition.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-quiz" */ "../../public/rulebooks/events/ECE_Quiz_Competition.pdf"
    ),
  "/rulebooks/events/ECE_PaintBall_and_Fun_Event.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-paintball" */ "../../public/rulebooks/events/ECE_PaintBall_and_Fun_Event.pdf"
    ),
  "/rulebooks/events/Cultural_Nukkad_Natak.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cultural-nukkad" */ "../../public/rulebooks/events/Cultural_Nukkad_Natak.pdf"
    ),
  "/rulebooks/events/Cultural_Singing.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cultural-singing" */ "../../public/rulebooks/events/Cultural_Singing.pdf"
    ),
  "/rulebooks/events/Cultural_Dance.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cultural-dance" */ "../../public/rulebooks/events/Cultural_Dance.pdf"
    ),
  "/rulebooks/events/Mechanical_E_Sports.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-esports" */ "../../public/rulebooks/events/Mechanical_E_Sports.pdf"
    ),
  "/rulebooks/CE.pdf": () =>
    import(/* webpackChunkName: "rulebook-ce" */ "../../public/rulebooks/CE.pdf"),
  "/rulebooks/CSE.pdf": () =>
    import(/* webpackChunkName: "rulebook-cse" */ "../../public/rulebooks/CSE.pdf"),
  "/rulebooks/Cultural.pdf": () =>
    import(/* webpackChunkName: "rulebook-cultural" */ "../../public/rulebooks/Cultural.pdf"),
  "/rulebooks/ECE.pdf": () =>
    import(/* webpackChunkName: "rulebook-ece" */ "../../public/rulebooks/ECE.pdf"),
  "/rulebooks/EE.pdf": () =>
    import(/* webpackChunkName: "rulebook-ee" */ "../../public/rulebooks/EE.pdf"),
  "/rulebooks/ME.pdf": () =>
    import(/* webpackChunkName: "rulebook-me" */ "../../public/rulebooks/ME.pdf"),
};

export function hasRulebookChunk(rulebookPath: string): boolean {
  return Boolean(RULEBOOK_CHUNK_LOADERS[rulebookPath]);
}

export function dataUrlToPdfBlobUrl(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (!base64) {
    throw new Error("Empty PDF data payload.");
  }
  const binary = window.atob(base64);
  if (binary.length === 0) {
    throw new Error("Empty PDF binary payload.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
}

export interface LoadRulebookOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

const DEFAULT_RULEBOOK_TIMEOUT_MS = 20_000;

export async function loadRulebookBlobUrl(
  rulebookPath: string,
  options: LoadRulebookOptions = {},
): Promise<string> {
  const chunkLoader = RULEBOOK_CHUNK_LOADERS[rulebookPath];
  if (!chunkLoader) {
    throw new Error(`No chunk loader registered for ${rulebookPath}`);
  }

  const { signal, timeoutMs = DEFAULT_RULEBOOK_TIMEOUT_MS } = options;
  if (signal?.aborted) {
    throw new Error("Rulebook loading was cancelled.");
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  let timeoutId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      controller.abort();
      reject(new Error("Timed out while loading the rulebook PDF."));
    }, timeoutMs);
  });

  try {
    const mod = await Promise.race([chunkLoader(), timeoutPromise]);
    if (signal?.aborted) {
      throw new Error("Rulebook loading was cancelled.");
    }
    if (typeof mod.default === "string" && mod.default.startsWith("data:")) {
      return dataUrlToPdfBlobUrl(mod.default);
    }
    const targetUrl = typeof mod.default === "string" && mod.default ? mod.default : rulebookPath;
    const response = await Promise.race([
      fetch(targetUrl, { signal: controller.signal }),
      timeoutPromise,
    ]);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
    if (contentType.includes("text/html")) {
      throw new Error("Rulebook file was not found (received HTML fallback).");
    }
    const blob = await Promise.race([response.blob(), timeoutPromise]);
    if (blob.size === 0) {
      throw new Error("Downloaded rulebook PDF is empty.");
    }
    return URL.createObjectURL(blob);
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
    signal?.removeEventListener("abort", onAbort);
  }
}

const DEFAULT_DOCUMENT_FILENAME = "document.pdf";

function extractCleanBasename(raw?: string): string {
  if (typeof raw !== "string") return "";
  const withoutQuery = raw.split(/[?#]/)[0].trim();
  if (!withoutQuery) return "";
  const segments = withoutQuery.split(/[\\/]+/).filter(Boolean);
  const candidate = segments.length > 0 ? segments[segments.length - 1] : "";
  const cleaned = Array.from(
    candidate.replace(/[<>:"/\\|?*]/g, ""),
    (ch) => (ch.charCodeAt(0) < 32 ? "" : ch),
  )
    .join("")
    .replace(/^\.+/, "")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return "";
  return cleaned;
}

export function sanitizeDownloadFilename(
  rawName?: string,
  fallbackUrl?: string,
): string {
  const fromName = extractCleanBasename(rawName);
  if (fromName) return fromName;

  if (typeof fallbackUrl === "string") {
    const trimmedUrl = fallbackUrl.trim();
    if (trimmedUrl && !/^(blob|data):/i.test(trimmedUrl)) {
      const fromUrl = extractCleanBasename(trimmedUrl);
      if (fromUrl) return fromUrl;
    }
  }

  return DEFAULT_DOCUMENT_FILENAME;
}

export function triggerBlobDownload(objectUrl: string, fileName: string): void {
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = sanitizeDownloadFilename(fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function hasControlOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 92) {
      return true;
    }
  }
  return false;
}

export function resolveSafeDocumentUrl(
  rawUrl?: string,
  pageNumber?: number,
): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlOrBackslash(trimmed)) return "";

  const isHttp = /^https?:\/\//i.test(trimmed);
  const isRootRelative = trimmed.startsWith("/") && !trimmed.startsWith("//");
  if (!isHttp && !isRootRelative) return "";

  let safeBase = trimmed;
  if (isHttp) {
    const authorityMatch = trimmed.match(/^https?:\/\/([^/?#\s]+)/i);
    if (!authorityMatch || authorityMatch[1].includes("@")) return "";
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      if (parsed.username || parsed.password) return "";
      if (!parsed.hostname) return "";
    } catch {
      return "";
    }
  } else {
    safeBase = `${process.env.PUBLIC_URL || ""}${trimmed}`;
  }

  const page = Number(pageNumber);
  if (Number.isFinite(page) && page >= 1 && !safeBase.includes("#")) {
    return `${safeBase}#page=${page}&view=FitH`;
  }
  return safeBase;
}

export interface FetchRemoteDocumentOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function fetchRemoteDocumentBlobUrl(
  url: string,
  expectedFileName: string,
  timeoutOrOptions: number | FetchRemoteDocumentOptions = DEFAULT_RULEBOOK_TIMEOUT_MS,
): Promise<string> {
  const timeoutMs =
    typeof timeoutOrOptions === "number"
      ? timeoutOrOptions
      : timeoutOrOptions?.timeoutMs ?? DEFAULT_RULEBOOK_TIMEOUT_MS;
  const signal =
    typeof timeoutOrOptions === "number" ? undefined : timeoutOrOptions?.signal;
  const safeUrl = resolveSafeDocumentUrl(url);
  if (!safeUrl) {
    throw new Error("Unsupported document URL");
  }
  const boundFetch: typeof fetch =
    typeof window !== "undefined" && typeof window.fetch === "function"
      ? (window.fetch.bind(window) as typeof fetch)
      : fetch;
  const response: Response = await fetchWithTimeout(
    boundFetch,
    safeUrl,
    signal ? { signal } : {},
    timeoutMs,
  );
  const contentType = (response.headers?.get?.("content-type") || "").toLowerCase();
  const isHtmlFallback =
    contentType.includes("text/html") &&
    !(expectedFileName || "").toLowerCase().endsWith(".html");
  if (!response.ok || isHtmlFallback) {
    throw new Error(`HTTP ${response.status || "ERROR"}`);
  }
  const blob: Blob = await response.blob();
  return URL.createObjectURL(blob);
}
