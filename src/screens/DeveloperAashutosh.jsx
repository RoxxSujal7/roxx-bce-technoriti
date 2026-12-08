import React from "react";
import Elias from "../components/ui/elias-author-hero";
import { FONT_CSS } from "../components/ui/elias-fonts";
import { getDeveloperBySlug } from "../content/developers";
import "./DeveloperAashutosh.scss";

const DeveloperAashutosh = () => {
  const developer = getDeveloperBySlug("aashutosh");

  const eliasBooks = [
    {
      label: "Core Layer 01",
      title: "PostgreSQL, RLS & RPC Functions",
      coverLines: ["Postgres,", "RLS &", "RPC"],
      topics: ["PostgreSQL", "Supabase", "Role Access"],
      art: "sunrise",
      colors: { cover: "#e8eef2", type: "#12202c", spine: "#cfdbe3" },
      chapter: "Layer 01",
      chapterTitle: "PostgreSQL, RLS & RPC",
      text: "Designed relational schemas, row-level security policies, and transactional SQL RPC functions powering registration integrity.",
    },
    {
      label: "Core Layer 02",
      title: "Edge Functions & Payment Verification",
      coverLines: ["Edge APIs", "& Payment", "Checks"],
      topics: ["Deno Edge", "Supabase", "UPI / UTR"],
      art: "lamp",
      colors: { cover: "#e2eff3", type: "#0f2830", spine: "#c4dfe8" },
      chapter: "Layer 02",
      chapterTitle: "Edge Functions & UTR",
      text: "Built server-side Deno Edge Functions for team registration, join flows, and UTR payment verification without client trust.",
    },
    {
      label: "Core Layer 03",
      title: "Registration, Dashboard & Admin UI",
      coverLines: ["Portal UI", "& Admin", "Systems"],
      topics: ["React 18", "Portal UI", "2FA Login"],
      art: "path",
      colors: { cover: "#eef2f5", type: "#16232e", spine: "#d7e1e8" },
      chapter: "Layer 03",
      chapterTitle: "Portal UI & 2FA",
      text: "Engineered multi-step event registration, team management dashboards, entry passes, and admin verification workflows.",
    },
  ];

  return (
    <div className="dev-aashutosh-page">
      <style>{FONT_CSS}</style>

      <div className="dev-aashutosh-elias-wrap">
        <Elias
          className="dev-aashutosh-elias"
          brand={{ name: "Aashutosh", href: "#/developers/aashutosh" }}
          navLinks={{
            left: [
              { label: "Developers", href: "#/developers" },
              { label: "Sujal", href: "#/developers/sujal" },
            ],
            right: [
              {
                label: "Aashutosh",
                href: "#/developers/aashutosh",
                active: true,
              },
              { label: "Register", href: "#/register" },
            ],
          }}
          navCta={{ label: "Dashboard", href: "#/dashboard" }}
          navStatus={{
            label: "Technoriti '27",
            detail: "BCE Bhagalpur",
          }}
          name={{ first: "Aashutosh", last: "Mishra" }}
          portrait={{
            src: `${process.env.PUBLIC_URL || ""}/developers/aashutosh-cutout.png`,
            alt: developer?.photoAlt || developer?.name || "Aashutosh Kumar Mishra",
            width: 1200,
            height: 1176,
          }}
          intro={{
            roles: [],
            headline: [],
            description: "",
          }}
          books={eliasBooks}
          bookCard={{
            href: "#/developers/aashutosh",
            open: "Inspect",
            close: "Close and show the next layer",
            folio: "01",
          }}
          letter={{
            eyebrow: "Technoriti '27",
            greeting: "Dear tomorrow,",
            stamp: "Shipped",
            postmark: "BCE",
            seal: "AM",
            sealing: "Sealing for",
            counter: "Note",
            messages: [
              "Every schema migration, RLS policy, and edge function was built so participants can register, form teams, and verify passes without friction.",
              "From atomic team creation to server-side payment checks, the portal keeps every state transition predictable and auditable.",
              "Whether you are checking in a team or auditing registrations in the admin panel, the system is ready for Technoriti ’27.",
              "Built with care at Bhagalpur College of Engineering for the Mathematics & Computing community.",
            ],
          }}
        />
      </div>
    </div>
  );
};

export default DeveloperAashutosh;
