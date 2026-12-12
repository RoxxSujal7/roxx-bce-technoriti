import React from "react";
import { Link, useNavigate } from "react-router-dom";
import Elias from "../components/ui/elias-author-hero";
import { LinkedinIcon } from "../components/ui/SocialIcons";
import { getDeveloperBySlug } from "../content/developers";
import { useMotion } from "../context/MotionContext";
import "./DeveloperAashutosh.scss";

const ELIAS_BOOKS = [
  {
    label: "Core Layer 01",
    title: "Database & System Architecture",
    coverLines: ["Database,", "System", "Design"],
    topics: ["Database", "Architecture", "Scalability"],
    art: "sunrise",
    colors: { cover: "#e8eef2", type: "#12202c", spine: "#cfdbe3" },
    chapter: "Layer 01",
    chapterTitle: "Database & Architecture",
    text: "Designed relational database schemas, indexing, access models, and scalable system architecture built for high-volume festival traffic.",
  },
  {
    label: "Core Layer 02",
    title: "Node.js Server & Backend APIs",
    coverLines: ["Node.js", "Server &", "Backend"],
    topics: ["Node.js", "REST APIs", "Backend"],
    art: "lamp",
    colors: { cover: "#e2eff3", type: "#0f2830", spine: "#c4dfe8" },
    chapter: "Layer 02",
    chapterTitle: "Node.js & Backend",
    text: "Built the Node.js server layer, backend API endpoints, authentication controls, and automated server-side verification pipelines.",
  },
  {
    label: "Core Layer 03",
    title: "UI/UX Design & Frontend Systems",
    coverLines: ["UI / UX", "Design &", "Frontend"],
    topics: ["UI/UX", "React", "Responsive"],
    art: "path",
    colors: { cover: "#eef2f5", type: "#16232e", spine: "#d7e1e8" },
    chapter: "Layer 03",
    chapterTitle: "UI/UX & Frontend",
    text: "Crafted fast, responsive interfaces, interactive workflows, and cohesive dark/light design systems across desktop and mobile.",
  },
];

const HERO_MOTION = {
  delays: {
    nav: 0,
    first: 0.04,
    last: 0.1,
    portrait: 0.12,
    book: 0.16,
    pad: 0.18,
    intro: 0.18,
    socials: 0.24,
  },
  letter: {
    perCharacter: 0.024,
    pauseAfterPunctuation: 0.14,
    beforeSeal: 3.4,
    press: 0.55,
    sealHold: 1.2,
  },
  spotlight: {
    readyAfter: 0.45,
  },
};

const LETTER_MESSAGES = [
  "Hello! I'm Aashutosh Kumar Mishra, a passionate Full-Stack Software Developer, UI/UX Designer, and Tech Entrepreneur from Bihar, India. I am currently pursuing a BS in Data Science and Applications from IIT Madras and a B.Tech in Mathematics and Computing from Bhagalpur College of Engineering (BCE Bhagalpur).",
  "Through code and design, I turn ideas into working products. These include OZO Mart, a hyperlocal quick-commerce platform; Elevengram (Elvngram), a real-time encrypted messaging app; Project ROTO, an offline emergency mesh communication system; and Swastik, a public health surveillance platform shortlisted by Startup Bihar. I also built the complete backend and several UI components of the official Technoriti website.",
  "My focus is always on fast performance, clean UI/UX, and zero-cost, scalable architecture. Beyond development, I enjoy commercial video editing, brand identity design, and creative storytelling.",
];

const DeveloperAashutosh = () => {
  const navigate = useNavigate();
  const { useStaticFallback } = useMotion();
  const developer = getDeveloperBySlug("aashutosh");

  return (
    <div className="dev-aashutosh-page">
      <div className="dev-aashutosh-elias-wrap">
        <Link
          to="/developers/sujal"
          aria-label="Visit Developer Sujal Kumar page"
          title="Developer 01 — Sujal Kumar"
          className="dev-aashutosh-sujal-btn"
        >
          <span className="dev-aashutosh-sujal-arrow" aria-hidden="true">←</span>
          <span>Sujal Kumar</span>
        </Link>
        <a
          href="https://www.linkedin.com/in/-aashu-kr/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Aashutosh Kumar Mishra on LinkedIn"
          title="Connect on LinkedIn"
          className="dev-aashutosh-linkedin-btn"
        >
          <LinkedinIcon className="dev-aashutosh-linkedin-icon" />
          <span>LinkedIn</span>
        </a>
        <Elias
          className="dev-aashutosh-elias"
          showSplash={false}
          showNav={false}
          reducedMotion={useStaticFallback ? true : undefined}
          onNavigate={navigate}
          motion={HERO_MOTION}
          name={{ first: "Aashutosh", last: "Mishra" }}
          portrait={{
            src: `${process.env.PUBLIC_URL || ""}/developers/aashutosh-cutout.webp`,
            alt: developer?.photoAlt || developer?.name || "Aashutosh Kumar Mishra",
            width: 1200,
            height: 1166,
          }}
          intro={{
            roles: [],
            headline: [],
            description: "",
          }}
          books={ELIAS_BOOKS}
          bookCard={{
            href: "/developers/aashutosh",
            open: "Inspect",
            close: "Close and show the next layer",
            folio: "01",
          }}
          letter={{
            eyebrow: "About Aashutosh",
            greeting: "",
            stamp: "Shipped",
            postmark: "BCE",
            seal: "AM",
            sealing: "Sealing note",
            counter: "Note",
            messages: LETTER_MESSAGES,
          }}
        />
      </div>
    </div>
  );
};

export default DeveloperAashutosh;
