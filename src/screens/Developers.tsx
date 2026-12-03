import React from "react";
import { ArrowUpRight } from "lucide-react";
import "@fontsource/anton/400.css";
import "@fontsource/inter-tight/500.css";
import "@fontsource/inter-tight/600.css";
import "@fontsource/inter-tight/700.css";
import HelixRibbonHero, { type HelixProject } from "../components/ui/helix-ribbon-hero";
import portraitImg from "../assets/developers/portrait.webp";
import work1Img from "../assets/developers/work-1.webp";
import work2Img from "../assets/developers/work-2.webp";
import work3Img from "../assets/developers/work-3.webp";
import work4Img from "../assets/developers/work-4.webp";
import work5Img from "../assets/developers/work-5.webp";
import work6Img from "../assets/developers/work-6.webp";
import "./Developers.scss";

const DEVELOPER_PROJECTS: HelixProject[] = [
  { src: work1Img, title: "UDAAN" },
  { src: work2Img, title: "Sargam" },
  { src: work3Img, title: "BR Ambedkar Digital Library" },
  { src: work4Img, title: "Portfolio" },
  { src: work5Img, title: "Photography" },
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
  "ECE student at Bhagalpur College of Engineering. I build websites for clubs and libraries, like UDAAN, Sargam and the BR Ambedkar Digital Library, and I shoot photography on the side.";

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

const Developers = () => {
  const [lowPower] = React.useState(isLowPowerDevice);
  const selectedLinks = SELECTED_WORKS.filter((work) => Boolean(work.url));

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }, []);

  return (
    <div className="developers-page">
      <HelixRibbonHero
        greeting="Hey, I'm"
        name="Sujal"
        brand="Sujal"
        portrait={portraitImg}
        portraitAlt="Portrait of Sujal"
        projects={DEVELOPER_PROJECTS}
        links={DEVELOPER_LINKS}
        cta={{ label: "Contact", href: "#/contact" }}
        count="( 6 projects )"
        bio={DEVELOPER_BIO}
        background="var(--site-bg, #000000)"
        foreground="var(--site-fg, #ffffff)"
        height="calc(100svh - var(--dev-nav-h, 63px))"
        autoPlay={!lowPower}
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
