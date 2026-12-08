import { useState } from "react";
import { useNavigate } from "react-router-dom";
import TitleJumbotron from "../components/Title_Jumbotron";
import { team_page_subtitle } from '../content/subtitle_texts';
import "./Team.scss";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import GsapFlipCard from "../components/ui/gsap-card-flip";
import LeaderMorphCard from "../components/LeaderMorphCard";
import {
    digitalVision,
    leadershipSections,
    noticeAttribution,
} from "../content/teams";

const MORPH_TIERS = new Set(["featured", "prominent", "secondary"]);

const Teams = () => {
    const navigate = useNavigate();
    const [expandedLeaderId, setExpandedLeaderId] = useState(null);
    const [openMorphId, setOpenMorphId] = useState(null);

    const toggleLeaderCard = (leaderId) => {
        if (!leaderId) return;
        setExpandedLeaderId((prev) => (prev === leaderId ? null : leaderId));
    };

    return (
        <div className="Teams">
            <TitleJumbotron bigHeader={"Meet the Team"} bigHeaderCaps={"TECHNORITI '27"} subtitle={team_page_subtitle} />

            <ThemedGravityStars count={180}>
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
                                const leaderId = member?.id || `${section.id || "sec"}-${name || idx}`;

                                if (MORPH_TIERS.has(section.tier)) {
                                    return (
                                        <div
                                            key={`${section.id}-${name || "member"}-${idx}`}
                                            className="team-morph-slot"
                                        >
                                            <LeaderMorphCard
                                                member={member}
                                                roleTitle={section.title || "Leadership"}
                                                noticeAttribution={noticeAttribution}
                                                loading={section.tier === "featured" ? "eager" : "lazy"}
                                                open={openMorphId === leaderId}
                                                onOpenChange={(nextOpen) =>
                                                    setOpenMorphId((prev) =>
                                                        nextOpen ? leaderId : prev === leaderId ? null : prev,
                                                    )
                                                }
                                            />
                                        </div>
                                    );
                                }

                                const photoSrc = member?.img || member?.photo || "";
                                const routeTarget = member?.route || "";
                                const rawPhotos = Array.isArray(member?.photos) && member.photos.length
                                    ? member.photos
                                    : photoSrc
                                    ? [photoSrc]
                                    : [];
                                const isInteractive = Boolean(routeTarget) || rawPhotos.length > 0;
                                const isExpanded = !routeTarget && isInteractive && expandedLeaderId === leaderId;
                                const handleCardActivate = () => {
                                    if (routeTarget) {
                                        navigate(routeTarget);
                                        return;
                                    }
                                    if (isInteractive) {
                                        toggleLeaderCard(leaderId);
                                    }
                                };

                                if (isExpanded) {
                                    const memberItems = rawPhotos.map((src, photoIdx) => ({
                                        id: `${leaderId}-photo-${photoIdx}`,
                                        image: src,
                                        alt: name || "Committee member",
                                        name,
                                        role: section.title || "Leadership",
                                        caption: member?.caption || "",
                                    }));

                                    return (
                                        <article
                                            key={`${section.id}-${name || "member"}-${idx}`}
                                            className={`team-leader-card team-leader-card--${section.tier || "grid"} team-leader-card--expanded`}
                                        >
                                            <GsapFlipCard
                                                items={memberItems}
                                                defaultOpened={true}
                                                closeLabel="Close"
                                                onClose={() => setExpandedLeaderId(null)}
                                                showCounter={memberItems.length > 1}
                                                title={name}
                                                meta={section.title || "Leadership"}
                                                description={designation}
                                                backgroundColor="transparent"
                                                textColor="var(--site-fg, #ffffff)"
                                                mutedColor="var(--site-fg-secondary, rgba(255, 255, 255, 0.72))"
                                                accentColor="var(--site-accent-bright, #93a6ff)"
                                                rounded={18}
                                            />
                                        </article>
                                    );
                                }

                                return (
                                    <article
                                        key={`${section.id}-${name || "member"}-${idx}`}
                                        role={isInteractive ? "button" : undefined}
                                        tabIndex={isInteractive ? 0 : undefined}
                                        aria-expanded={!routeTarget && isInteractive ? false : undefined}
                                        onClick={isInteractive ? handleCardActivate : undefined}
                                        onKeyDown={
                                            isInteractive
                                                ? (e) => {
                                                    if (e.key === "Enter" || e.key === " ") {
                                                        e.preventDefault();
                                                        handleCardActivate();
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
                                                    style={member?.photoPosition ? { objectPosition: member.photoPosition } : undefined}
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
