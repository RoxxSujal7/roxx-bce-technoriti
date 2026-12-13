"use client";

import React from "react";

// Types
export interface SocialLinkItem {
  href: string;
  icon: React.ReactNode;
  className: string;
  delay?: string;
  label?: string;
}

interface SocialBoxProps {
  href: string;
  icon: React.ReactNode;
  className: string;
  delay?: string;
  label?: string;
}

export interface SocialCardProps {
  title?: React.ReactNode;
  socialLinks?: SocialLinkItem[];
  className?: string;
}

// SVG Icons
const InstagramIcon = () => (
  <svg viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg" className="svg" aria-hidden="true">
    <path d="M 9.9980469 3 C 6.1390469 3 3 6.1419531 3 10.001953 L 3 20.001953 C 3 23.860953 6.1419531 27 10.001953 27 L 20.001953 27 C 23.860953 27 27 23.858047 27 19.998047 L 27 9.9980469 C 27 6.1390469 23.858047 3 19.998047 3 L 9.9980469 3 z M 22 7 C 22.552 7 23 7.448 23 8 C 23 8.552 22.552 9 22 9 C 21.448 9 21 8.552 21 8 C 21 7.448 21.448 7 22 7 z M 15 9 C 18.309 9 21 11.691 21 15 C 21 18.309 18.309 21 15 21 C 11.691 21 9 18.309 9 15 C 9 11.691 11.691 9 15 9 z M 15 11 A 4 4 0 0 0 11 15 A 4 4 0 0 0 15 19 A 4 4 0 0 0 19 15 A 4 4 0 0 0 15 11 z" />
  </svg>
);

const TwitterIcon = () => (
  <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" className="svg" aria-hidden="true">
    <path d="M459.37 151.716c.325 4.548.325 9.097.325 13.645 0 138.72-105.583 298.558-298.558 298.558-59.452 0-114.68-17.219-161.137-47.106 8.447.974 16.568 1.299 25.34 1.299 49.055 0 94.213-16.568 130.274-44.832-46.132-.975-84.792-31.188-98.112-72.772 6.498.974 12.995 1.624 19.818 1.624 9.421 0 18.843-1.3 27.614-3.573-48.081-9.747-84.143-51.98-84.143-102.985v-1.299c13.969 7.797 30.214 12.67 47.431 13.319-28.264-18.843-46.781-51.005-46.781-87.391 0-19.492 5.197-37.36 14.294-52.954 51.655 63.675 129.3 105.258 216.365 109.807-1.624-7.797-2.599-15.918-2.599-24.04 0-57.828 46.782-104.934 104.934-104.934 30.213 0 57.502 12.67 76.67 33.137 23.715-4.548 46.456-13.32 66.599-25.34-7.798 24.366-24.366 44.833-46.132 57.827 21.117-2.273 41.584-8.122 60.426-16.243-14.292 20.791-32.161 39.308-52.628 54.253z" />
  </svg>
);

const DiscordIcon = () => (
  <svg viewBox="0 0 640 512" xmlns="http://www.w3.org/2000/svg" className="svg" aria-hidden="true">
    <path d="M524.531,69.836a1.5,1.5,0,0,0-.764-.7A485.065,485.065,0,0,0,404.081,32.03a1.816,1.816,0,0,0-1.923.91,337.461,337.461,0,0,0-14.9,30.6,447.848,447.848,0,0,0-134.426,0,309.541,309.541,0,0,0-15.135-30.6,1.89,1.89,0,0,0-1.924-.91A483.689,483.689,0,0,0,116.085,69.137a1.712,1.712,0,0,0-.788.676C39.068,183.651,18.186,294.69,28.43,404.354a2.016,2.016,0,0,0,.765,1.375A487.666,487.666,0,0,0,176.02,479.918a1.9,1.9,0,0,0,2.063-.676A348.2,348.2,0,0,0,208.12,430.4a1.86,1.86,0,0,0-1.019-2.588,321.173,321.173,0,0,1-45.868-21.853,1.885,1.885,0,0,1-.185-3.126c3.082-2.309,6.166-4.711,9.109-7.137a1.819,1.819,0,0,1,1.9-.256c96.229,43.917,200.41,43.917,295.5,0a1.812,1.812,0,0,1,1.924.233c2.944,2.426,6.027,4.851,9.132,7.16a1.884,1.884,0,0,1-.162,3.126,301.407,301.407,0,0,1-45.89,21.83,1.875,1.875,0,0,0-1,2.611,391.055,391.055,0,0,0,30.014,48.815,1.864,1.864,0,0,0,2.063.7A486.048,486.048,0,0,0,610.7,405.729a1.882,1.882,0,0,0,.765-1.352C623.729,277.594,590.933,167.465,524.531,69.836ZM222.491,337.58c-28.972,0-52.844-26.587-52.844-59.239S193.056,219.1,222.491,219.1c29.665,0,53.306,26.82,52.843,59.239C275.334,310.993,251.924,337.58,222.491,337.58Zm195.38,0c-28.971,0-52.843-26.587-52.843-59.239S388.437,219.1,417.871,219.1c29.667,0,53.307,26.82,52.844,59.239C470.715,310.993,447.538,337.58,417.871,337.58Z" />
  </svg>
);

const SOCIAL_CARD_CSS = `
.technoriti-social-card-scope .card {
  position: relative;
  width: 152px;
  height: 152px;
  background: var(--site-surface-alt, rgba(255, 255, 255, 0.06));
  border-radius: 22px;
  border: 1px solid var(--site-border-strong, rgba(255, 255, 255, 0.16));
  overflow: hidden;
  box-shadow: var(--site-shadow, rgba(0, 0, 0, 0.45) 0px 8px 20px -6px);
  transition: transform 0.7s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s ease;
  cursor: pointer;
}

.technoriti-social-card-scope .background {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at 100% 107%,
    #ff89cc 0%,
    #ab3ec0 24%,
    #6071e4 55%,
    #00d4ff 100%
  );
  opacity: 0.92;
}

.technoriti-social-card-scope .logo {
  position: absolute;
  right: 50%;
  bottom: 50%;
  transform: translate(50%, 50%);
  transition: all 0.5s cubic-bezier(0.22, 1, 0.36, 1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: 'Space Grotesk', 'Poppins', sans-serif;
  font-size: 0.92rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #ffffff;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);
  pointer-events: none;
  white-space: nowrap;
}

.technoriti-social-card-scope .icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  font-size: 16px;
  line-height: 1;
  color: rgba(255, 255, 255, 0.92);
  transition: color 0.35s ease, transform 0.35s ease;
}

.technoriti-social-card-scope .icon .svg {
  fill: currentColor;
  width: 100%;
  height: 100%;
}

.technoriti-social-card-scope .icon svg {
  width: 100%;
  height: 100%;
  transition: transform 0.35s ease, filter 0.35s ease;
}

.technoriti-social-card-scope .box {
  position: absolute;
  padding: 6px 6px 0 0;
  text-align: right;
  background: rgba(255, 255, 255, 0.26);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  border-top: 1.5px solid rgba(255, 255, 255, 0.85);
  border-right: 1px solid rgba(255, 255, 255, 0.72);
  border-radius: 14% 24% 12% 38%;
  box-shadow: rgba(15, 23, 42, 0.25) 6px -6px 18px 0px;
  transform-origin: bottom left;
  transition: all 0.65s cubic-bezier(0.22, 1, 0.36, 1);
}

.technoriti-social-card-scope a {
  text-decoration: none;
  color: inherit;
}

.technoriti-social-card-scope .box:hover .icon,
.technoriti-social-card-scope a:focus-visible .box .icon {
  color: #ffffff;
  transform: scale(1.12);
}

.technoriti-social-card-scope .box1 {
  width: 86%;
  height: 86%;
  bottom: -86%;
  left: -86%;
  transition-delay: 0.16s;
}

.technoriti-social-card-scope .box1:hover {
  background: radial-gradient(circle at 30% 107%, #0a66c2 0%, #3b82f6 65%, #93c5fd 100%);
}

.technoriti-social-card-scope .box2 {
  width: 68%;
  height: 68%;
  bottom: -68%;
  left: -68%;
  transition-delay: 0.1s;
}

.technoriti-social-card-scope .box2:hover {
  background: radial-gradient(circle at 30% 107%, #fdf497 0%, #fd5949 45%, #d6249f 70%, #285aeb 100%);
}

.technoriti-social-card-scope .box3 {
  width: 50%;
  height: 50%;
  bottom: -50%;
  left: -50%;
  transition-delay: 0.04s;
}

.technoriti-social-card-scope .box3:hover {
  background: radial-gradient(circle at 30% 107%, #1d9bf0 0%, #38bdf8 70%, #7dd3fc 100%);
}

.technoriti-social-card-scope .box4 {
  width: 32%;
  height: 32%;
  bottom: -32%;
  left: -32%;
  padding: 6px 6px 0 0;
  transition-delay: 0s;
}

.technoriti-social-card-scope .box4:hover {
  background: radial-gradient(circle at 30% 107%, #dc2626 0%, #ef4444 65%, #fca5a5 100%);
}

.technoriti-social-card-scope .card:hover,
.technoriti-social-card-scope .card:focus-within,
.technoriti-social-card-scope .card[data-expanded="true"] {
  transform: scale(1.03);
  box-shadow: 0 18px 36px -10px rgba(96, 113, 228, 0.38);
}

.technoriti-social-card-scope .card:hover .logo,
.technoriti-social-card-scope .card:focus-within .logo,
.technoriti-social-card-scope .card[data-expanded="true"] .logo {
  opacity: 0;
  transform: translate(50%, 40%) scale(0.92);
}

.technoriti-social-card-scope .card:hover .box,
.technoriti-social-card-scope .card:focus-within .box,
.technoriti-social-card-scope .card[data-expanded="true"] .box {
  bottom: -1px;
  left: -1px;
}

@media (hover: none) {
  .technoriti-social-card-scope .logo {
    opacity: 0;
  }

  .technoriti-social-card-scope .box {
    bottom: -1px;
    left: -1px;
  }
}

@media (max-width: 575px) {
  .technoriti-social-card-scope .card {
    width: 136px;
    height: 136px;
    border-radius: 20px;
  }

  .technoriti-social-card-scope .icon {
    width: 15px;
    height: 15px;
    font-size: 15px;
  }

  .technoriti-social-card-scope .box {
    padding: 5px 5px 0 0;
  }

  .technoriti-social-card-scope .box4 {
    padding: 5px 5px 0 0;
  }
}

.technoriti-social-card-scope a:focus-visible .box {
  outline: 2px solid #ffffff;
  outline-offset: -2px;
}
`;

// Components
const SocialBox = ({ href, icon, className, delay, label }: SocialBoxProps) => {
  const isExternal = /^https?:\/\//i.test(href);
  const content = (
    <div className={`box ${className}`} style={delay ? { transitionDelay: delay } : undefined}>
      <span className="icon">{icon}</span>
    </div>
  );
  if (isExternal) {
    return (
      <a
        href={href}
        aria-label={label || "Social link"}
        target="_blank"
        rel="noopener noreferrer"
      >
        {content}
      </a>
    );
  }
  return (
    <a href={href} aria-label={label || "Social link"}>
      {content}
    </a>
  );
};

export const SocialCard = ({
  title = "Socials",
  className = "",
  socialLinks = [
    { href: "#", icon: <InstagramIcon />, className: "box1", label: "Instagram" },
    { href: "##", icon: <TwitterIcon />, className: "box2", delay: "0.2s", label: "Twitter" },
    { href: "###", icon: <DiscordIcon />, className: "box3", delay: "0.4s", label: "Discord" },
  ],
}: SocialCardProps) => {
  const [expanded, setExpanded] = React.useState(false);
  const hasBox4Link = socialLinks.some((link) => link.className === "box4");

  return (
    <div className={`technoriti-social-card-scope${className ? ` ${className}` : ""}`}>
      <style>{SOCIAL_CARD_CSS}</style>
      <div
        className="card"
        data-expanded={expanded ? "true" : undefined}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) return;
          setExpanded((prev) => !prev);
        }}
      >
        <div className="background" />
        <div className="logo">{title}</div>

        {socialLinks.map((link, index) => (
          <SocialBox
            key={link.label || index}
            href={link.href}
            icon={link.icon}
            className={link.className}
            delay={link.delay}
            label={link.label}
          />
        ))}

        {!hasBox4Link ? (
          <div className="box box4" style={{ transitionDelay: "0.6s" }} />
        ) : null}
      </div>
    </div>
  );
};

export const Component = () => {
  return (
    <div className="min-h-screen w-full bg-gray-100 flex items-center justify-center p-4">
      <SocialCard />
    </div>
  );
};

export default SocialCard;
