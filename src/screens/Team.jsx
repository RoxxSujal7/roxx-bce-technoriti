import { useState } from "react";
import { useNavigate } from "react-router-dom";
import TitleJumbotron from "../components/Title_Jumbotron";
import { team_page_subtitle } from '../content/subtitle_texts';
import "./Team.scss";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import LeaderMorphCard from "../components/LeaderMorphCard";
import {
    digitalVision,
    leadershipSections,
    noticeAttribution,
} from "../content/teams";

const MORPH_TIERS = new Set(["featured", "prominent", "secondary"]);

const Teams = () => {
    const navigate = useNavigate();
    const [openMorphId, setOpenMorphId] = useState(null);

    return (
        <div className="Teams">
            <TitleJumbotron bigHeader={"Meet the Team"} bigHeaderCaps={"TECHNORITI '27"} subtitle={team_page_subtitle} />

            <ThemedGravityStars count={180}>
            {/* Official Leadership & Committees (BCE Notice No. 2363) */}
            {(leadershipSections || []).map((section) => {
                const members = Array.isArray(section?.members) ? section.members : [];
                if (!members.length) return null;
                const isDeveloperSection = section.id === "developers";
                const isMorphSection = MORPH_TIERS.has(section.tier) || isDeveloperSection;
                const gridVariant = isDeveloperSection ? "prominent" : section.tier || "grid";

                return (
                    <Container key={section.id || section.title} className="wrapper my-5">
                        <h2 className="wrapper__heading mb-4">
                            {section.title || "Committee"}
                            <span className="dot_color">.</span>
                        </h2>
                        <div className={`team-leader-grid team-leader-grid--${gridVariant}`}>
                            {members.map((member, idx) => {
                                const name = member?.name || "";
                                const designation = member?.designation || "";
                                const leaderId = member?.id || `${section.id || "sec"}-${name || idx}`;

                                if (isMorphSection) {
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
                                                objectPosition={member?.photoPosition}
                                                actionLabel={isDeveloperSection && member?.route ? "View Profile" : undefined}
                                                onAction={
                                                    isDeveloperSection && member?.route
                                                        ? () => navigate(member.route)
                                                        : undefined
                                                }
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

                                return (
                                    <article
                                        key={`${section.id}-${name || "member"}-${idx}`}
                                        className={`team-leader-card team-leader-card--${section.tier || "grid"}`}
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
