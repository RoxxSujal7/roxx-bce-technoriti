import React from "react";
import { ArrowUpRight } from "lucide-react";
import "@fontsource/anton/400.css";
import "@fontsource/inter-tight/500.css";
import "@fontsource/inter-tight/600.css";
import "@fontsource/inter-tight/700.css";
import HelixRibbonHero, { type HelixProject } from "../components/ui/helix-ribbon-hero";
import DeveloperSwitcher from "../components/DeveloperSwitcher";
import portraitImg from "../assets/developers/portrait.webp";
import work1Img from "../assets/developers/work-1.webp";
import work2Img from "../assets/developers/work-2.webp";
import work3Img from "../assets/developers/work-3.webp";
import work4Img from "../assets/developers/work-4.webp";
import work6Img from "../assets/developers/work-6.webp";
import "./Developers.scss";

const DEVELOPER_PROJECTS: HelixProject[] = [
  { src: work1Img, title: "UDAAN" },
  { src: work2Img, title: "Sargam" },
  { src: work3Img, title: "BR Ambedkar Digital Library" },
  { src: work4Img, title: "Portfolio" },
  { src: work6Img, title: "Technoriti '27" },
];

type SelectedWorkLink = {
  title: string;
  url: string;
};

const SELECTED_WORKS: SelectedWorkLink[] = [
  { title: "UDAAN", url: "https://roxx-udaan-bce.pages.dev/" },
  { title: "BR Ambedkar Digital Library", url: "https://ambedkar-archive.vercel.app/" },
  { title: "Portfolio", url: "https://portfolio-roxx.vercel.app/" },
  { title: "Technoriti '27", url: "https://roxx-bce-technoriti-7.vercel.app/#/" },
];

const DEVELOPER_LINKS = [
  { label: "Home", href: "#/" },
  { label: "Events", href: "#/events" },
  { label: "Team", href: "#/team" },
  { label: "Contact", href: "#/contact" },
];

const DEVELOPER_BIO =
  "Full-Stack Developer & ECE student at Bhagalpur College of Engineering. I build websites and platforms for campus clubs and libraries, like UDAAN, Sargam and the BR Ambedkar Digital Library, and I shoot photography on the side.";

function isLowPowerDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  if (nav.connection?.saveData === true) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2) return true;
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) return true;
  return false;
}

const AUTOPLAY_SAFETY_MS = 18200;

const Developers = () => {
  const [lowPower] = React.useState(isLowPowerDevice);
  const [finished, setFinished] = React.useState(false);
  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const selectedLinks = SELECTED_WORKS.filter((work) => Boolean(work.url));

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }, []);

  React.useEffect(() => {
    if (lowPower || finished) return undefined;
    if (typeof window === "undefined") return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return undefined;

    let cancelled = false;
    let sawGridPhase = false;
    let pollId: number | undefined;
    let safetyId: number | undefined;
    let settleId: number | undefined;

    const cleanup = () => {
      cancelled = true;
      if (pollId !== undefined) window.clearInterval(pollId);
      if (safetyId !== undefined) window.clearTimeout(safetyId);
      if (settleId !== undefined) window.clearTimeout(settleId);
      window.removeEventListener("wheel", onInteract);
      window.removeEventListener("touchstart", onInteract);
      window.removeEventListener("keydown", onInteract);
      window.removeEventListener("scroll", onScroll);
    };

    const onInteract = () => cleanup();
    const onScroll = () => {
      if (window.scrollY > 4) cleanup();
    };

    window.addEventListener("wheel", onInteract, { passive: true });
    window.addEventListener("touchstart", onInteract, { passive: true });
    window.addEventListener("keydown", onInteract);
    window.addEventListener("scroll", onScroll, { passive: true });

    const checkCycleEnd = () => {
      if (cancelled) return;
      const host = wrapperRef.current;
      if (!host) return;
      const root = host.querySelector(".hrh-root");
      if (!root || root.getAttribute("data-ready") !== "true") return;

      if (safetyId === undefined) {
        safetyId = window.setTimeout(() => {
          if (!cancelled) {
            cleanup();
            setFinished(true);
          }
        }, AUTOPLAY_SAFETY_MS);
      }

      const cards = Array.from(host.querySelectorAll(".hrh-card"));
      const l1 = host.querySelector(".hrh-view h1.hrh-line");
      const group = host.querySelector(".hrh-group");
      const foot = host.querySelector(".hrh-foot");
      if (!cards.length || !l1 || !group || !foot) return;

      const maxCardOp = Math.max(
        0,
        ...cards.map((el) => Number.parseFloat(getComputedStyle(el).opacity) || 0)
      );
      const l1Op = Number.parseFloat(getComputedStyle(l1).opacity) || 0;
      const footOp = Number.parseFloat(getComputedStyle(foot).opacity) || 0;
      const helixHidden = getComputedStyle(group).visibility === "hidden";

      if (maxCardOp > 0.5 && l1Op < 0.05) {
        sawGridPhase = true;
      }

      // Stop autoplay during the post-rewind rest window once the hero settles at cur ≈ 0.
      if (sawGridPhase && helixHidden && maxCardOp <= 0.02 && l1Op >= 0.99 && footOp >= 0.99) {
        if (pollId !== undefined) {
          window.clearInterval(pollId);
          pollId = undefined;
        }
        settleId = window.setTimeout(() => {
          if (!cancelled) {
            cleanup();
            setFinished(true);
          }
        }, 120);
      }
    };

    pollId = window.setInterval(checkCycleEnd, 120);
    return cleanup;
  }, [lowPower, finished]);

  return (
    <div ref={wrapperRef} className="developers-page">
      <DeveloperSwitcher activeSlug="sujal" />
      <HelixRibbonHero
        greeting="Hey, I'm"
        name="Sujal Kumar"
        brand="Sujal Kumar"
        portrait={portraitImg}
        portraitAlt="Portrait of Sujal Kumar"
        projects={DEVELOPER_PROJECTS}
        links={DEVELOPER_LINKS}
        cta={{ label: "Contact", href: "#/contact" }}
        count={`( ${DEVELOPER_PROJECTS.length} projects )`}
        bio={DEVELOPER_BIO}
        background="var(--site-bg, #000000)"
        foreground="var(--site-fg, #ffffff)"
        height="calc(100svh - var(--dev-nav-h, 63px))"
        autoPlay={!lowPower && !finished}
        fontHref={null}
      />

      {selectedLinks.length > 0 && (
        <section className="selected-works-section" aria-labelledby="selected-works-heading">
          <div className="selected-works-inner">
            <h2 id="selected-works-heading" className="selected-works-heading">
              Selected works
            </h2>
            <ul className="selected-works-list">
              {selectedLinks.map((work) => (
                <li key={work.title} className="selected-works-item">
                  <a
                    href={work.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="selected-works-link"
                    aria-label={`${work.title} (opens in a new tab)`}
                  >
                    <span className="selected-works-title">{work.title}</span>
                    <ArrowUpRight className="selected-works-icon" size={16} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
};

export default Developers;
