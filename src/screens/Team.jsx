import { Suspense, lazy, useMemo } from "react";
import TitleJumbotron from "../components/Title_Jumbotron";
import { team_page_subtitle } from '../content/subtitle_texts';
import "./Team.scss";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import {
    digitalVision,
    leadershipSections,
    noticeAttribution,
} from "../content/teams";

const GsapFlipCard = lazy(() => import("../components/ui/gsap-card-flip"));

const Teams = () => {
    const photographedLeaders = useMemo(() => {
        const items = [];
        for (const section of leadershipSections || []) {
            const members = Array.isArray(section?.members) ? section.members : [];
            for (let idx = 0; idx < members.length; idx += 1) {
                const member = members[idx];
                const photoSrc = member?.img || member?.photo;
                if (!photoSrc || !member?.name) continue;
                items.push({
                    id: `${section.id || "leader"}-${idx}`,
                    image: photoSrc,
                    alt: member.designation ? `${member.name} — ${member.designation}` : member.name,
                    caption: member.designation ? `${member.name} — ${member.designation}` : member.name,
                });
            }
        }
        return items;
    }, []);

    return (
        <div className="Teams">
            <TitleJumbotron bigHeader={"Meet the Team"} bigHeaderCaps={"TECHNORITI '27"} subtitle={team_page_subtitle} />

            <ThemedGravityStars count={180}>
            {photographedLeaders.length > 0 && (
                <section className="leadership-flip-section" aria-label="Leadership gallery">
                    <Suspense fallback={<div className="leadership-flip-fallback" aria-hidden="true" />}>
                        <GsapFlipCard
                            items={photographedLeaders}
                            title="Leadership"
                            meta="TECHNORITI '27"
                            description={team_page_subtitle}
                            captionLines={4}
                            backgroundColor="var(--site-bg, #000000)"
                            textColor="var(--site-fg, #ffffff)"
                            mutedColor="var(--site-fg-muted, rgba(255, 255, 255, 0.65))"
                        />
                    </Suspense>
                </section>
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
