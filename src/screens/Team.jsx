import { useMemo, useRef, useState } from "react";
import TitleJumbotron from "../components/Title_Jumbotron";
import { team_page_subtitle } from '../content/subtitle_texts';
import "./Team.scss";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import GsapFlipCard from "../components/ui/gsap-card-flip";
import {
    digitalVision,
    leadershipSections,
    noticeAttribution,
} from "../content/teams";

const Teams = () => {
    const [activeLeaderId, setActiveLeaderId] = useState(null);
    const showcaseRef = useRef(null);

    const galleryItems = useMemo(() => {
        const collected = [];
        for (const section of leadershipSections || []) {
            for (const member of section?.members || []) {
                const photoSrc = member?.img || member?.photo;
                if (photoSrc) {
                    collected.push({
                        id: member.id || member.name,
                        image: photoSrc,
                        alt: member.name,
                        name: member.name,
                        role: `${section.title} • ${member.designation}`,
                        caption: member.caption || member.designation,
                    });
                }
            }
        }
        return collected;
    }, []);

    const focusLeaderInGallery = (leaderId) => {
        if (!leaderId) return;
        setActiveLeaderId(leaderId);
        showcaseRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    };

    return (
        <div className="Teams">
            <TitleJumbotron bigHeader={"Meet the Team"} bigHeaderCaps={"TECHNORITI '27"} subtitle={team_page_subtitle} />

            <ThemedGravityStars count={180}>
            {galleryItems.length > 0 && (
                <Container ref={showcaseRef} className="wrapper my-5">
                    <div className="d-flex flex-wrap align-items-end justify-content-between gap-2 mb-3">
                        <div>
                            <h2 className="wrapper__heading mb-1">
                                Leadership Spotlight
                                <span className="dot_color">.</span>
                            </h2>
                            <p className="team-notice-attribution mb-0">
                                Click the portrait stack or any featured Patron card below to inspect.
                            </p>
                        </div>
                    </div>
                    <div className="team-flip-showcase">
                        <GsapFlipCard
                            items={galleryItems}
                            activeId={activeLeaderId}
                            onClose={() => setActiveLeaderId(null)}
                            title="Institutional Leadership"
                            meta="Technoriti '27 • BCE Bhagalpur"
                            description="Guiding Technoriti '27 toward engineering excellence, innovation, and academic rigor."
                            backgroundColor="transparent"
                            textColor="var(--site-fg, #ffffff)"
                            mutedColor="var(--site-fg-secondary, rgba(255, 255, 255, 0.72))"
                            accentColor="var(--site-accent-bright, #e879f9)"
                            stackPrompt="Click stack to fan out Leadership • Arrow keys or click thumbnails to swap"
                            rounded={20}
                            stackRotation={3}
                        />
                    </div>
                </Container>
            )}

            {/* Official Leadership & Committees (BCE Notice No. 2363) */}
            {(leadershipSections || []).map((section) => {
                const members = Array.isArray(section?.members) ? section.members : [];
                if (!members.length) return null;

                return (
                    <Container key={section.id || section.title} className="wrapper my-5">
                        <h2 className="wrapper__heading mb-4">
                            {section.title || "Committee"}
                            <span className="dot_color">.</span>
                        </h2>
                        <div className={`team-leader-grid team-leader-grid--${section.tier || "grid"}`}>
                            {members.map((member, idx) => {
                                const name = member?.name || "";
                                const designation = member?.designation || "";
                                const photoSrc = member?.img || member?.photo || "";
                                const leaderId = member?.id || name;
                                const isInteractive = Boolean(photoSrc && leaderId);
                                return (
                                    <article
                                        key={`${section.id}-${name || "member"}-${idx}`}
                                        role={isInteractive ? "button" : undefined}
                                        tabIndex={isInteractive ? 0 : undefined}
                                        onClick={isInteractive ? () => focusLeaderInGallery(leaderId) : undefined}
                                        onKeyDown={
                                            isInteractive
                                                ? (e) => {
                                                    if (e.key === "Enter" || e.key === " ") {
                                                        e.preventDefault();
                                                        focusLeaderInGallery(leaderId);
                                                    }
                                                }
                                                : undefined
                                        }
                                        className={`team-leader-card team-leader-card--${section.tier || "grid"}${isInteractive ? " team-leader-card--interactive" : ""}`}
                                    >
                                        <div className="team-leader-portrait-wrap">
                                            {photoSrc ? (
                                                <img
                                                    src={photoSrc}
                                                    alt={name || "Committee member"}
                                                    className="team-leader-portrait"
                                                    loading="lazy"
                                                />
                                            ) : (
                                                <div className="team-leader-placeholder" aria-hidden="true">
                                                    <svg viewBox="0 0 24 24" fill="currentColor" className="team-leader-silhouette">
                                                        <circle cx="12" cy="8" r="4" />
                                                        <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                                                    </svg>
                                                </div>
                                            )}
                                        </div>
                                        <div className="team-leader-info">
                                            {name ? <h3 className="team-leader-name">{name}</h3> : null}
                                            {designation ? <p className="team-leader-designation">{designation}</p> : null}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </Container>
                );
            })}

            {noticeAttribution ? (
                <Container className="wrapper my-3">
                    <p className="team-notice-attribution">{noticeAttribution}</p>
                </Container>
            ) : null}

            {/* The Person Behind the Digital Vision */}
            {digitalVision && (
                <Container className="wrapper my-5 digital-vision-section">
                    <div className="digital-vision-card">
                        <div className="digital-vision-header">
                            <span className="digital-vision-badge">ATTRIBUTION</span>
                            <h2 className="digital-vision-title">{digitalVision.title || ""}</h2>
                        </div>
                        <div className="digital-vision-body">
                            <h2 className="digital-vision-name">{digitalVision.name || ""}</h2>
                            <div className="digital-vision-meta">
                                <span className="digital-vision-dept">{digitalVision.department || ""}</span>
                                <span className="digital-vision-divider">•</span>
                                <span className="digital-vision-batch">Batch {digitalVision.batch || ""}</span>
                            </div>
                            <div className="digital-vision-inst">{digitalVision.institution || ""}</div>
                        </div>
                    </div>
                </Container>
            )}

            <div className='emptybox'></div>
            </ThemedGravityStars>
        </div>
    );
};

export default Teams;
