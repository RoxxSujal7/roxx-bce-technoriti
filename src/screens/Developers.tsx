import React from "react";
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
    </div>
  );
};

export default Developers;
