import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Code2, Cpu } from "lucide-react";
import { DEVELOPERS_LIST, DEVELOPER_DIRECTORY_URL } from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DeveloperSwitcher.scss";

const DeveloperSwitcher = ({ activeSlug = "", className = "" }) => {
  return (
    <nav
      className={`dev-switcher-bar ${className}`.trim()}
      aria-label="Developer profile switcher"
    >
      <div className="dev-switcher-inner">
        <Link
          to={DEVELOPER_DIRECTORY_URL}
          onMouseEnter={() => prefetchRoute(DEVELOPER_DIRECTORY_URL)}
          onFocus={() => prefetchRoute(DEVELOPER_DIRECTORY_URL)}
          className={`dev-switcher-hub-link${!activeSlug ? " is-active" : ""}`}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>All Developers</span>
        </Link>

        <div className="dev-switcher-tabs" role="group" aria-label="Select developer">
          {DEVELOPERS_LIST.map((dev) => {
            const isActive = dev.id === activeSlug;
            const Icon = dev.id === "aashutosh" ? Cpu : Code2;
            return (
              <Link
                key={dev.id}
                to={dev.route}
                onMouseEnter={() => prefetchRoute(dev.route)}
                onFocus={() => prefetchRoute(dev.route)}
                aria-current={isActive ? "page" : undefined}
                aria-label={`${dev.slotLabel}: ${dev.name} ${dev.bracketRole}`}
                className={`dev-switcher-tab dev-switcher-tab--${dev.accent}${
                  isActive ? " is-active" : ""
                }`}
              >
                <Icon size={14} aria-hidden="true" className="dev-switcher-tab-icon" />
                <span className="dev-switcher-tab-slot">{dev.slotLabel}</span>
                <span className="dev-switcher-tab-name">{dev.name}</span>
                <span className="dev-switcher-tab-role">{dev.bracketRole}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
};

export default DeveloperSwitcher;
