import * as React from "react";
import "./reading-morph-card.scss";

/**
 * Reading Morph Card — one card with two faces.
 *
 * At rest it is dark and full-bleed: title and author top left, a frosted
 * action pill top right, and stats along the bottom. Hover, focus, or tap it
 * and it morphs into a light card with the photo in a rounded frame, title,
 * designation, synopsis, stats, and raised button.
 */

export interface ReadingStat {
  value: string;
  label: string;
  /** Shown only on the dark face (the light face keeps non-restOnly stats beside the button). */
  restOnly?: boolean;
}

export interface ReadingScene {
  src: string;
  alt: string;
}

export interface ReadingMorphCardProps {
  title?: string;
  author?: string;
  synopsis?: string;
  stats?: ReadingStat[];
  /** The first scene is the cover; the rest join it in the carousel. */
  scenes?: ReadingScene[];
  resumeLabel?: string;
  onResume?: () => void;
  /** Force a face: true = light, false = dark. Leave undefined for hover/focus/tap. */
  open?: boolean;
  /** Optional callback when interactive open state changes. */
  onOpenChange?: (nextOpen: boolean) => void;
  /** Pause blur/outside-tap close while a child modal/dialog is open. */
  pauseClose?: boolean;
  /** Card width; it never grows past its container. */
  width?: string;
  /** Card height. Must be a definite length. */
  height?: string;
  /** External font stylesheet URL, or null to use the site's CSS font stack. */
  fontHref?: string | null;
  /** CSS object-position for portrait focal alignment. */
  objectPosition?: string;
  /** Native image loading mode. */
  loading?: "eager" | "lazy";
  className?: string;
}

const DEFAULT_SCENES: ReadingScene[] = [];
const DEFAULT_STATS: ReadingStat[] = [];

// #region motion
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Progress of x through [a, b], eased in and out. */
export function seg(x: number, a: number, b: number) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** One exact step of a critically damped spring: no overshoot, reversible mid-flight. */
export function springStep(x: number, v: number, target: number, omega: number, dt: number) {
  const d = x - target;
  const c = v + omega * d;
  const e = Math.exp(-omega * dt);
  return [target + (d + c * dt) * e, (c - omega * (d + c * dt)) * e];
}
/** Offset, in slide widths, of slide j from the carousel position s on a ring of n slides. */
export function ringOffset(j: number, s: number, n: number) {
  const k = j + n * Math.round((s - j) / n);
  return k - s;
}
/** Leading curve: reaches its end before p does (power 2 or 3). */
export const lead = (p: number, k: number) => 1 - Math.pow(1 - clamp01(p), k);
/** Clip insets for a box (top y, height h) split at the frame edge fb: [light ink bottom inset, dark ink top inset]. */
export function inkCut(y: number, h: number, fb: number) {
  const cut = Math.min(Math.max(fb - y, 0), h);
  return [h - cut, cut];
}
// #endregion motion

type Box = { x: number; y: number; w: number; h: number };
type Geo = {
  frame: [Box, Box];
  title: [Box, Box];
  author: [Box, Box];
  btn: [Box, Box];
  stats: [Box, Box][];
  dividers: Box[];
  synopsis: Box;
};

const R_OUT = 22;
const INSET = 7;
const R_IN = R_OUT - INSET;
const OMEGA = 6;

type Live = {
  frame: HTMLDivElement | null;
  scrim: HTMLDivElement | null;
  ctl: HTMLDivElement | null;
  title: HTMLDivElement | null;
  author: HTMLDivElement | null;
  btn: HTMLButtonElement | null;
  btnShadow: HTMLDivElement | null;
  glass: HTMLSpanElement | null;
  solid: HTMLSpanElement | null;
  labelL: HTMLSpanElement | null;
  labelD: HTMLSpanElement | null;
  syn: HTMLParagraphElement | null;
  slides: (HTMLImageElement | null)[];
  stats: (HTMLDivElement | null)[];
  dividers: (HTMLDivElement | null)[];
};

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter((part) => part && !/^(dr\.|prof\.|mr\.|ms\.|mrs\.|md\.)$/i.test(part))
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "TR";
}

export default function ReadingMorphCard({
  title = "",
  author = "",
  synopsis = "",
  stats = DEFAULT_STATS,
  scenes = DEFAULT_SCENES,
  resumeLabel,
  onResume,
  open,
  onOpenChange,
  pauseClose = false,
  width = "min(460px, 100%)",
  height = "544px",
  fontHref = null,
  objectPosition = "50% 25%",
  loading = "lazy",
  className,
}: ReadingMorphCardProps) {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const toggleRef = React.useRef<HTMLButtonElement>(null);
  const ghostA = React.useRef<HTMLDivElement>(null);
  const ghostB = React.useRef<HTMLDivElement>(null);
  const live = React.useRef<Live>({
    frame: null,
    scrim: null,
    ctl: null,
    title: null,
    author: null,
    btn: null,
    btnShadow: null,
    glass: null,
    solid: null,
    labelL: null,
    labelD: null,
    syn: null,
    slides: [],
    stats: [],
    dividers: [],
  });
  const geo = React.useRef<Geo | null>(null);
  const anim = React.useRef({ m: 0, mv: 0, s: 0, sv: 0, raf: 0, last: 0, reduced: false });
  const target = React.useRef({ m: 0, s: 0 });
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);
  const wasSwipeRef = React.useRef(false);
  const lastPointerTypeRef = React.useRef("");
  const suppressFocusOpenRef = React.useRef(false);

  const [hovered, setHovered] = React.useState(false);
  const [focusOpen, setFocusOpen] = React.useState(false);
  const [tapped, setTapped] = React.useState(false);
  const [index, setIndex] = React.useState(0);

  const isControlled = open !== undefined;
  const isOpen = open ?? (hovered || focusOpen || tapped);
  const isOpenRef = React.useRef(isOpen);
  isOpenRef.current = isOpen;
  const n = Math.max(scenes.length, 1);
  const hasMultipleScenes = scenes.length > 1;
  const showButton = Boolean(resumeLabel);
  const shownStats = stats.filter((s) => !s.restOnly);

  const setOpenState = React.useCallback(
    (next: boolean) => {
      if (isControlled) {
        onOpenChange?.(next);
      }
    },
    [isControlled, onOpenChange],
  );

  // ---- draw one frame from the current spring values ----------------------
  const draw = React.useCallback(() => {
    const g = geo.current;
    const L = live.current;
    const card = cardRef.current;
    if (!g || !card) return;
    const { s } = anim.current;
    const m = seg(anim.current.m, 0, 1);
    const mf = lead(m, 1.5);
    const mt = lead(m, 2.4);
    const mb = lead(m, 3);
    const at = (p: [Box, Box], k: number) => ({
      x: lerp(p[0].x, p[1].x, k),
      y: lerp(p[0].y, p[1].y, k),
      w: lerp(p[0].w, p[1].w, k),
      h: lerp(p[0].h, p[1].h, k),
    });
    const place = (el: HTMLElement, b: Box) => {
      el.style.transform = "translate3d(" + b.x + "px," + b.y + "px,0)";
    };
    const ink = (el: HTMLElement, b: Box, fb: number) => {
      const c = inkCut(b.y, b.h, fb);
      const l = el.children[0] as HTMLElement;
      const d = el.children[1] as HTMLElement;
      if (l) l.style.clipPath = "inset(0 -40px " + c[0] + "px -40px)";
      if (d) d.style.clipPath = "inset(" + c[1] + "px -40px 0 -40px)";
    };

    const f = at(g.frame, mf);
    const fb = f.y + f.h;
    if (L.frame) {
      place(L.frame, f);
      L.frame.style.width = f.w + "px";
      L.frame.style.height = f.h + "px";
      L.frame.style.borderRadius = lerp(R_OUT + 1, R_IN, mf) + "px";
    }
    if (L.scrim) L.scrim.style.opacity = String(1 - seg(m, 0, 0.5));
    const ctl = seg(m, 0.9, 1);
    if (L.ctl) {
      const active = isOpenRef.current;
      L.ctl.style.opacity = String(ctl);
      L.ctl.style.pointerEvents = "none";
      L.ctl.style.visibility = active || ctl > 0.01 ? "visible" : "hidden";
      L.ctl.dataset.active = active && ctl > 0.6 ? "true" : "false";
      (L.ctl as HTMLDivElement & { inert: boolean }).inert = !active;
    }
    L.slides.forEach((img, j) => {
      if (!img) return;
      const o = ringOffset(j, s, n);
      const near = Math.abs(o) < 0.999;
      img.style.transform = "translate3d(" + (near ? o * f.w : 2 * f.w) + "px,0,0)";
      img.style.visibility = near ? "visible" : "hidden";
    });

    const t = at(g.title, mt);
    if (L.title) {
      place(L.title, t);
      L.title.style.width = t.w + 1 + "px";
      L.title.style.fontSize = lerp(22, 26, mt) + "px";
      ink(L.title, t, fb);
    }
    const a = at(g.author, mt);
    if (L.author) {
      place(L.author, a);
      L.author.style.width = a.w + 1 + "px";
      ink(L.author, a, fb);
    }
    const b = at(g.btn, mb);
    const cut = inkCut(b.y, b.h, fb);
    if (L.btn) {
      place(L.btn, b);
      L.btn.style.width = b.w + "px";
      L.btn.style.height = b.h + "px";
    }
    if (L.btnShadow) {
      place(L.btnShadow, b);
      L.btnShadow.style.width = b.w + "px";
      L.btnShadow.style.height = b.h + "px";
      L.btnShadow.style.opacity = String(cut[1] / Math.max(b.h, 1));
    }
    const top = "inset(0 0 " + cut[0] + "px 0)";
    const bottom = "inset(" + cut[1] + "px 0 0 0)";
    if (L.glass) L.glass.style.clipPath = top;
    if (L.labelL) L.labelL.style.clipPath = top;
    if (L.solid) L.solid.style.clipPath = bottom;
    if (L.labelD) L.labelD.style.clipPath = bottom;

    g.stats.forEach((p, i) => {
      const el = L.stats[i];
      if (!el) return;
      const r = at(p, m);
      place(el, r);
      el.style.width = Math.max(r.w, 1) + "px";
      el.style.opacity = String(stats[i] && stats[i].restOnly ? 1 - seg(m, 0, 0.25) : 1);
      ink(el, r, fb);
    });
    g.dividers.forEach((d, i) => {
      const el = L.dividers[i];
      if (!el) return;
      place(el, d);
      el.style.height = d.h + "px";
      el.style.opacity = String(1 - seg(m, 0, 0.2));
    });
    const syn = seg(m, 0.84, 1);
    if (L.syn) {
      L.syn.style.transform =
        "translate3d(" + g.synopsis.x + "px," + (g.synopsis.y + (1 - syn) * 8) + "px,0)";
      L.syn.style.width = g.synopsis.w + "px";
      L.syn.style.opacity = String(syn);
    }
  }, [n, stats]);

  // ---- measure both ghost faces ---------------------------------------------
  const measure = React.useCallback(() => {
    const card = cardRef.current;
    const A = ghostA.current;
    const B = ghostB.current;
    if (!card || !A || !B) return;
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      card.style.removeProperty("height");
      const cr = card.getBoundingClientRect();
      const needed = isOpenRef.current
        ? Math.max(cr.height, A.scrollHeight, B.scrollHeight)
        : Math.max(cr.height, A.scrollHeight);
      if (needed > cr.height + 1) {
        card.style.setProperty("height", `${Math.ceil(needed)}px`, "important");
      }
    } else if (height) {
      card.style.height = height;
    }
    const cr = card.getBoundingClientRect();
    const r = (el: Element | null): Box => {
      if (!el) return { x: 0, y: 0, w: 0, h: 0 };
      const q = el.getBoundingClientRect();
      return { x: q.left - cr.left, y: q.top - cr.top, w: q.width, h: q.height };
    };
    const q = (root: HTMLElement, sel: string) => root.querySelector(sel);
    const qa = (root: HTMLElement, sel: string) =>
      Array.prototype.slice.call(root.querySelectorAll(sel)) as Element[];
    const statsA = qa(A, ".rmc-gs").map(r);
    const statsBEls = qa(B, ".rmc-gs").map(r);
    let bi = 0;
    const pairs: [Box, Box][] = statsA.map((sa, i) => {
      if (stats[i] && stats[i].restOnly) {
        const prev = statsBEls[Math.max(bi - 1, 0)] || sa;
        const prevA = statsA[Math.max(i - 1, 0)];
        return [sa, { x: prev.x + (sa.x - prevA.x), y: prev.y, w: sa.w, h: sa.h }];
      }
      const sb = statsBEls[bi++] || sa;
      return [sa, sb];
    });
    const dividers = qa(A, ".rmc-gdiv").map(r);
    geo.current = {
      frame: [{ x: -1, y: -1, w: cr.width + 2, h: cr.height + 2 }, r(q(B, ".rmc-gframe"))],
      title: [r(q(A, ".rmc-t")), r(q(B, ".rmc-t"))],
      author: [r(q(A, ".rmc-a")), r(q(B, ".rmc-a"))],
      btn: [r(q(A, ".rmc-gbtn")), r(q(B, ".rmc-gbtn"))],
      stats: pairs,
      dividers,
      synopsis: r(q(B, ".rmc-syn")),
    };
    draw();
  }, [draw, height, stats]);

  // ---- spring loop ------------------------------------------------------------
  const kick = React.useCallback(() => {
    const st = anim.current;
    if (st.raf) return;
    st.last = 0;
    const step = (now: number) => {
      const dt = st.last ? Math.min((now - st.last) / 1000, 1 / 30) : 1 / 60;
      st.last = now;
      const tg = target.current;
      if (st.reduced) {
        st.m = tg.m;
        st.mv = 0;
        st.s = tg.s;
        st.sv = 0;
      } else {
        const mm = springStep(st.m, st.mv, tg.m, OMEGA, dt);
        st.m = mm[0];
        st.mv = mm[1];
        const ss = springStep(st.s, st.sv, tg.s, 7.5, dt);
        st.s = ss[0];
        st.sv = ss[1];
      }
      const settled =
        Math.abs(st.m - tg.m) < 5e-4 &&
        Math.abs(st.mv) < 5e-3 &&
        Math.abs(st.s - tg.s) < 5e-4 &&
        Math.abs(st.sv) < 5e-3;
      if (settled) {
        st.m = tg.m;
        st.mv = 0;
        st.s = tg.s;
        st.sv = 0;
      }
      draw();
      st.raf = settled ? 0 : requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
  }, [draw]);

  React.useEffect(() => {
    const ctl = live.current.ctl;
    if (ctl) {
      (ctl as HTMLDivElement & { inert: boolean }).inert = !isOpen;
      ctl.style.visibility = isOpen ? "visible" : "hidden";
      ctl.dataset.active = isOpen ? "true" : "false";
    }
    target.current.m = isOpen ? 1 : 0;
    if (anim.current.reduced) {
      anim.current.m = target.current.m;
      anim.current.mv = 0;
    }
    kick();
  }, [isOpen, kick]);

  React.useEffect(() => {
    target.current.s = index;
    kick();
  }, [index, kick]);

  const initOpenRef = React.useRef(Boolean(open));
  React.useLayoutEffect(() => {
    const mq =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const onMq = () => {
      anim.current.reduced = Boolean(mq?.matches);
    };
    onMq();
    mq?.addEventListener?.("change", onMq);
    if (initOpenRef.current) {
      anim.current.m = 1;
      target.current.m = 1;
    }
    measure();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => measure()) : null;
    if (ro && cardRef.current) ro.observe(cardRef.current);
    if (ro) {
      for (const gh of [ghostA.current, ghostB.current]) {
        if (gh) {
          gh.querySelectorAll(".rmc-t,.rmc-a,.rmc-gbtn,.rmc-gs,.rmc-syn,.rmc-gframe").forEach(
            (el) => ro.observe(el),
          );
        }
      }
    }
    let alive = true;
    const onFonts = () => {
      if (alive) measure();
    };
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (fonts?.ready) fonts.ready.then(onFonts);
    fonts?.addEventListener?.("loadingdone", onFonts);
    const st = anim.current;
    return () => {
      alive = false;
      ro?.disconnect();
      fonts?.removeEventListener?.("loadingdone", onFonts);
      mq?.removeEventListener?.("change", onMq);
      if (st.raf) cancelAnimationFrame(st.raf);
      st.raf = 0;
    };
  }, [measure]);

  React.useLayoutEffect(() => {
    measure();
  }, [title, author, synopsis, resumeLabel, stats, scenes, isOpen, measure]);

  // A tap outside closes a tapped-open card.
  React.useEffect(() => {
    const activeTap = isControlled ? isOpen && !hovered && !focusOpen : tapped;
    if (!activeTap || pauseClose) return;
    const onDown = (e: PointerEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setTapped(false);
        setOpenState(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [focusOpen, hovered, isControlled, isOpen, pauseClose, setOpenState, tapped]);

  const go = (d: number) => setIndex((i) => i + d);
  const goTo = (j: number) =>
    setIndex((i) => {
      const cur = ((i % n) + n) % n;
      let d = j - cur;
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      return i + d;
    });
  const current = ((index % n) + n) % n;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const L = live.current;
  const statBlock = (s: ReadingStat) => (
    <>
      <span className="rmc-sv">{s.value}</span>
      <span className="rmc-sl">{s.label}</span>
    </>
  );

  return (
    <div
      ref={cardRef}
      className={"rmc-card" + (className ? " " + className : "")}
      style={{ width, height }}
      role="group"
      aria-roledescription="leader card"
      aria-label={author ? `${title}, ${author}` : title}
      data-open={isOpen ? "true" : "false"}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") {
          setHovered(true);
          setOpenState(true);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          setHovered(false);
          if (!focusOpen && !pauseClose) setOpenState(false);
        }
      }}
      onPointerDown={(e) => {
        lastPointerTypeRef.current = e.pointerType;
        if (e.pointerType === "mouse") return;
        wasSwipeRef.current = false;
        touchStartRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        if (e.pointerType === "mouse") return;
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
          wasSwipeRef.current = true;
        }
      }}
      onPointerCancel={() => {
        touchStartRef.current = null;
      }}
      onFocus={(e) => {
        if (suppressFocusOpenRef.current) {
          suppressFocusOpenRef.current = false;
          return;
        }
        let visible = false;
        try {
          visible = (e.target as Element).matches(":focus-visible");
        } catch {
          visible = true;
        }
        if (visible) {
          setFocusOpen(true);
          setOpenState(true);
        }
      }}
      onBlur={(e) => {
        if (pauseClose) return;
        if (!cardRef.current || !cardRef.current.contains(e.relatedTarget as Node)) {
          setFocusOpen(false);
          setOpenState(false);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          const hadDescendantFocus =
            Boolean(cardRef.current?.contains(document.activeElement)) &&
            document.activeElement !== toggleRef.current;
          setFocusOpen(false);
          setTapped(false);
          setOpenState(false);
          if (hadDescendantFocus) {
            suppressFocusOpenRef.current = true;
            toggleRef.current?.focus();
          }
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          lastPointerTypeRef.current = "";
        }
        if (!isOpen || !hasMultipleScenes) return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          go(1);
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          go(-1);
        }
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        className="rmc-toggle"
        aria-expanded={isOpen}
        aria-label={author ? `${title}, ${author}` : title}
        onClick={(e) => {
          if (wasSwipeRef.current) {
            wasSwipeRef.current = false;
            return;
          }
          const pointerType = lastPointerTypeRef.current;
          lastPointerTypeRef.current = "";
          if (pointerType === "mouse" && e.detail > 0) return;
          const next = !isOpen;
          const isKeyboard = e.detail === 0 && pointerType === "";
          setFocusOpen(isKeyboard ? next : false);
          if (isControlled) {
            setOpenState(next);
          } else {
            setTapped(next);
          }
        }}
      />
      {fontHref && /^(https:\/\/|\/)/.test(fontHref) ? (
        <link rel="stylesheet" href={fontHref} />
      ) : null}

      {/* Ghost faces: laid out for real, never shown, measured for the morph. */}
      <div ref={ghostA} className="rmc-ghost rmc-ghost-a" aria-hidden="true">
        <div className="rmc-head">
          <div className="rmc-headtxt">
            <span className="rmc-t" style={{ fontSize: 22 }}>
              {title}
            </span>
            <span className="rmc-a">{author}</span>
          </div>
          {showButton ? <span className="rmc-gbtn">{resumeLabel}</span> : null}
        </div>
        <div className="rmc-gstats">
          {stats.map((s, i) => (
            <div key={i} style={{ position: "relative", minWidth: 0 }}>
              {i > 0 ? (
                <span
                  className="rmc-gdiv"
                  style={{ position: "absolute", left: 0, top: 2, bottom: 2, width: 1 }}
                />
              ) : null}
              <div className="rmc-gstat">
                <span className="rmc-gs">{statBlock(s)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div ref={ghostB} className="rmc-ghost rmc-ghost-b" aria-hidden="true">
        <div className="rmc-gframe" />
        <div className="rmc-body">
          <span className="rmc-t" style={{ fontSize: 26 }}>
            {title}
          </span>
          <span className="rmc-a">{author}</span>
          {synopsis ? <p className="rmc-syn">{synopsis}</p> : null}
          <div className="rmc-foot">
            <div className="rmc-gstats">
              {shownStats.map((s, i) => (
                <div key={i} className="rmc-gstat">
                  <span className="rmc-gs">{statBlock(s)}</span>
                </div>
              ))}
            </div>
            {showButton ? <span className="rmc-gbtn">{resumeLabel}</span> : null}
          </div>
        </div>
      </div>

      {/* Live layers. */}
      <div
        className="rmc-frame"
        ref={(el) => {
          L.frame = el;
        }}
      >
        {scenes.length > 0 ? (
          scenes.map((sc, j) => (
            <img
              key={sc.src + j}
              ref={(el) => {
                L.slides[j] = el;
              }}
              className="rmc-slide"
              src={sc.src}
              alt={j === current ? sc.alt : ""}
              aria-hidden={j === current ? undefined : true}
              loading={loading}
              decoding="async"
              draggable={false}
              style={{ maxWidth: "none", width: "100%", height: "100%", objectPosition }}
            />
          ))
        ) : (
          <div className="rmc-placeholder" aria-hidden="true">
            {getInitials(title)}
          </div>
        )}
        <div
          className="rmc-scrim"
          ref={(el) => {
            L.scrim = el;
          }}
        />
        {hasMultipleScenes ? (
          <div
            className="rmc-ctl"
            ref={(el) => {
              L.ctl = el;
            }}
            aria-hidden={!isOpen || undefined}
            style={{ opacity: 0, visibility: isOpen ? "visible" : "hidden" }}
          >
            <button
              type="button"
              className="rmc-arrow"
              style={{ left: 10 }}
              tabIndex={isOpen ? 0 : -1}
              aria-label="Previous scene"
              onClick={() => go(-1)}
              onPointerUp={stop}
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10 3.5 5.5 8l4.5 4.5" />
              </svg>
            </button>
            <button
              type="button"
              className="rmc-arrow"
              style={{ right: 10 }}
              tabIndex={isOpen ? 0 : -1}
              aria-label="Next scene"
              onClick={() => go(1)}
              onPointerUp={stop}
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </button>
            <div className="rmc-dots">
              {scenes.map((_, j) => (
                <button
                  key={j}
                  type="button"
                  className="rmc-dot"
                  tabIndex={isOpen ? 0 : -1}
                  aria-label={"Show scene " + (j + 1) + " of " + n}
                  aria-current={j === current ? "true" : "false"}
                  onClick={() => goTo(j)}
                  onPointerUp={stop}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div
        className="rmc-live rmc-ink"
        ref={(el) => {
          L.title = el;
        }}
        style={{ zIndex: 2 }}
      >
        <span className="rmc-inkl">
          <h3 className="rmc-t" style={{ fontSize: "inherit" }}>
            {title}
          </h3>
        </span>
        <span className="rmc-inkd" aria-hidden="true">
          <span className="rmc-t" style={{ fontSize: "inherit" }}>
            {title}
          </span>
        </span>
      </div>

      <div
        className="rmc-live rmc-ink"
        ref={(el) => {
          L.author = el;
        }}
        style={{ zIndex: 2 }}
      >
        <span className="rmc-inkl">
          <span className="rmc-a" style={{ marginTop: 0 }}>
            {author}
          </span>
        </span>
        <span className="rmc-inkd" aria-hidden="true">
          <span className="rmc-a" style={{ marginTop: 0 }}>
            {author}
          </span>
        </span>
      </div>

      {synopsis ? (
        <p
          className="rmc-live rmc-syn"
          ref={(el) => {
            L.syn = el;
          }}
          aria-hidden={!isOpen || undefined}
          style={{ margin: 0, opacity: 0, zIndex: 1 }}
        >
          {synopsis}
        </p>
      ) : null}

      {stats.map((s, i) => (
        <div
          key={i}
          className="rmc-live rmc-ink"
          ref={(el) => {
            L.stats[i] = el;
          }}
          aria-hidden={Boolean(s.restOnly && isOpen) || undefined}
          style={{ zIndex: 2 }}
        >
          <span className="rmc-inkl">{statBlock(s)}</span>
          <span className="rmc-inkd" aria-hidden="true">
            {statBlock(s)}
          </span>
        </div>
      ))}

      {stats.slice(1).map((_, i) => (
        <div
          key={i}
          className="rmc-live rmc-div"
          ref={(el) => {
            L.dividers[i] = el;
          }}
          style={{ width: 1, zIndex: 2 }}
          aria-hidden="true"
        />
      ))}

      {showButton ? (
        <>
          <div
            className="rmc-btnshadow"
            ref={(el) => {
              L.btnShadow = el;
            }}
            aria-hidden="true"
          />
          <button
            type="button"
            className="rmc-btn"
            ref={(el) => {
              L.btn = el;
            }}
            onClick={() => {
              if (onResume) onResume();
            }}
            onPointerUp={stop}
          >
            <span
              className="rmc-glass"
              ref={(el) => {
                L.glass = el;
              }}
            />
            <span
              className="rmc-solid"
              ref={(el) => {
                L.solid = el;
              }}
            />
            <span
              className="rmc-bl rmc-bl-l"
              ref={(el) => {
                L.labelL = el;
              }}
            >
              {resumeLabel}
            </span>
            <span
              className="rmc-bl rmc-bl-d"
              ref={(el) => {
                L.labelD = el;
              }}
              aria-hidden="true"
            >
              {resumeLabel}
            </span>
          </button>
        </>
      ) : null}
    </div>
  );
}
