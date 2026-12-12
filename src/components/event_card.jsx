import { useEffect, useMemo, useRef, useState } from "react";
import "./event_card.scss";
import { useNavigate } from "react-router-dom";
import OneFaqQuestion from "./One_faq_question";
import eventmap, { competitionVideos, getEventRulebookUrl } from "../content/events";
import { Row, Col } from "react-bootstrap";
import { ExternalLink, FileText } from "lucide-react";
import ButtonWithIcon from "./ui/ButtonWithIcon";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { useMotion } from "../context/MotionContext";
import {
    isReducedMotionPreferred,
    isSaveDataEnabled,
    useElementInView,
} from "../lib/videoPlayback";

const getCategoryIconSvg = (categoryId) => {
    switch (categoryId) {
        case "robotics":
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="#00ffff" strokeWidth="1.8" className="sideimg-icon">
                    <rect x="3" y="11" width="18" height="10" rx="2" />
                    <circle cx="8.5" cy="16" r="1.5" fill="#00ffff" />
                    <circle cx="15.5" cy="16" r="1.5" fill="#00ffff" />
                    <path d="M12 2v5M8 7h8" strokeLinecap="round" />
                    <line x1="12" y1="18" x2="12" y2="18.01" strokeWidth="3" />
                </svg>
            );
        case "coding":
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="#00ff88" strokeWidth="1.8" className="sideimg-icon">
                    <polyline points="16 18 22 12 16 6" />
                    <polyline points="8 6 2 12 8 18" />
                    <line x1="14" y1="4" x2="10" y2="20" strokeLinecap="round" />
                </svg>
            );
        case "gaming":
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--site-accent, #6071e4)" strokeWidth="1.8" className="sideimg-icon">
                    <rect x="2" y="6" width="20" height="12" rx="6" />
                    <line x1="6" y1="12" x2="10" y2="12" />
                    <line x1="8" y1="10" x2="8" y2="14" />
                    <circle cx="15" cy="11" r="1" fill="#ffffff" />
                    <circle cx="17" cy="13" r="1" fill="#ffffff" />
                </svg>
            );
        case "design":
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="1.8" className="sideimg-icon">
                    <polygon points="12 2 2 22 22 22" />
                    <line x1="12" y1="8" x2="12" y2="16" />
                    <line x1="8" y1="16" x2="16" y2="16" />
                </svg>
            );
        case "cultural":
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="1.8" className="sideimg-icon">
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" strokeLinecap="round" />
                    <line x1="12" y1="19" x2="12" y2="22" strokeLinecap="round" />
                    <line x1="8" y1="22" x2="16" y2="22" strokeLinecap="round" />
                </svg>
            );
        case "quizzes":
        default:
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="1.8" className="sideimg-icon">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                    <line x1="12" y1="17" x2="12.01" y2="17" strokeWidth="2.5" />
                </svg>
            );
    }
};

function EventCard(props) {
    const navigate = useNavigate();
    const { prizesVisible } = useAuth();
    const { useStaticFallback } = useMotion();
    const showPrizes = typeof props.showPrizes === "boolean" ? props.showPrizes : Boolean(prizesVisible);
    const [pricing, setPricing] = useState({ first: 250, repeat: 100 });
    const [videoFailed, setVideoFailed] = useState(false);
    const desktopMediaRef = useRef(null);
    const mobileMediaRef = useRef(null);
    const desktopInView = useElementInView(desktopMediaRef);
    const mobileInView = useElementInView(mobileMediaRef);
    const saveData = useMemo(isSaveDataEnabled, []);
    const disableAutoVideo = saveData || isReducedMotionPreferred() || useStaticFallback;
    const mp = props.competition || eventmap[props.eventid] || eventmap["1"];
    const eventVideoSrc = mp?.video_src || (mp?.id ? competitionVideos[mp.id] : "") || "";

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) return;
        let mounted = true;
        supabase
            .from("pricing_settings")
            .select("first_team_fee_inr, repeat_team_fee_inr")
            .eq("id", "default")
            .maybeSingle()
            .then(({ data }) => {
                if (!mounted || !data) return;
                setPricing({
                    first: Number(data.first_team_fee_inr ?? 250),
                    repeat: Number(data.repeat_team_fee_inr ?? 100),
                });
            })
            .catch(() => {});
        return () => {
            mounted = false;
        };
    }, []);

    if (!mp) return null;

    const renderMediaArtwork = (mobile = false) => {
        const slotVisible = mobile ? mobileInView : desktopInView;
        if (eventVideoSrc && (!videoFailed || mp.cover_img)) {
            const playVideo = slotVisible && !disableAutoVideo && !videoFailed;
            return (
                <div className={`sideimg-box sideimg-box--video mx-auto${mobile ? " is-mobile" : ""}`}>
                    {playVideo ? (
                        <video
                            src={eventVideoSrc}
                            poster={mp.cover_img || undefined}
                            autoPlay
                            muted
                            loop
                            playsInline
                            disablePictureInPicture
                            controls={false}
                            preload="metadata"
                            aria-hidden="true"
                            onError={() => setVideoFailed(true)}
                            className="sideimg-video"
                        />
                    ) : (
                        <img
                            src={mp.cover_img}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            aria-hidden="true"
                            className="sideimg-video"
                        />
                    )}
                    <div className="sideimg-video-overlay">
                        <div className="sideimg-tag" style={mobile ? { fontSize: "1.08rem" } : undefined}>{mp.title}</div>
                        {!mobile && <div className="sideimg-sub">{mp.category || "Competition"}</div>}
                    </div>
                </div>
            );
        }
        return (
            <div
                className="sideimg-box mx-auto"
                style={mobile ? { maxWidth: "260px", minHeight: "200px" } : undefined}
            >
                {getCategoryIconSvg(mp.category_id)}
                <div className="sideimg-tag" style={mobile ? { fontSize: "1.1rem" } : undefined}>{mp.title}</div>
                {!mobile && <div className="sideimg-sub">{mp.category || "Competition"}</div>}
            </div>
        );
    };

    const faqitems = [];
    if (mp.faqques && mp.faqans) {
        for (let i = 0; i < mp.faqques.length; i++) {
            faqitems.push(
                <OneFaqQuestion
                    heading={mp.faqques[i]}
                    body={mp.faqans[i]}
                    id={`${props.eventid}-${i}`}
                    key={i}
                />
            );
        }
    }

    const handleRegisterClick = () => {
        navigate(`/register?arena=${encodeURIComponent(mp.id)}`);
    };

    const prizeBreakdown = [
        mp.first_prize ? `1st: ${mp.first_prize}` : null,
        mp.second_prize ? `2nd: ${mp.second_prize}` : null,
        mp.third_prize ? `3rd: ${mp.third_prize}` : null,
    ].filter(Boolean).join(" | ");

    const venueTiming = [mp.venue || "BCE Bhagalpur", mp.event_date, mp.event_time]
        .filter(Boolean)
        .join(" • ");

    return (
        <div className={`EventCard container${props.inlineMode ? " EventCard--inline" : ""}`}>
            <div className="row align-items-center">
                <div ref={desktopMediaRef} className="col-lg-4 col-md-5 d-none d-md-block imagecol">
                    {renderMediaArtwork(false)}
                </div>

                <div className="col-lg-8 col-md-7 col-12">
                    {!props.hideTitleRow && (
                        <div className="title_row">
                            <span>{mp.title}</span>
                            {mp.category && <span className="event-category-badge">{mp.category}</span>}
                        </div>
                    )}

                    <div ref={mobileMediaRef} className="d-block d-md-none mb-3 text-center">
                        {renderMediaArtwork(true)}
                    </div>

                    {/* Metadata highlights grid */}
                    <div className="event-meta-grid">
                        <Row>
                            {showPrizes && (
                                <Col sm={6} xs={12}>
                                    <div className="meta-box">
                                        <div className="meta-label">Prize Pool</div>
                                        <div className="meta-val prize-highlight">
                                            {mp.prize_pool || "₹5,000"}{" "}
                                            {prizeBreakdown ? <span className="meta-sub-note">({prizeBreakdown})</span> : null}
                                        </div>
                                    </div>
                                </Col>
                            )}
                            <Col sm={6} xs={12}>
                                <div className="meta-box">
                                    <div className="meta-label">Team Size &amp; Pass (Per Member)</div>
                                    <div className="meta-val">
                                        {mp.team_size || "1–4 Members"} •{" "}
                                        <span className="meta-fee-highlight">₹{pricing.first} / member</span>
                                    </div>
                                    <div className="meta-fee-note">
                                        1st event ₹{pricing.first} · Extra events ₹{pricing.repeat} per member
                                    </div>
                                </div>
                            </Col>
                            <Col sm={6} xs={12}>
                                <div className="meta-box">
                                    <div className="meta-label">Venue & Timing</div>
                                    <div className="meta-val">{venueTiming}</div>
                                </div>
                            </Col>
                            {props.hideCoordinator ? null : (
                                <Col sm={showPrizes ? 6 : 12} xs={12}>
                                    <div className="meta-box">
                                        <div className="meta-label">Coordinators</div>
                                        <div className="meta-val">
                                            {mp.coordinator || "TBA"}{" "}
                                            {mp.coordinator_phone ? <span className="meta-sub-note">({mp.coordinator_phone})</span> : null}
                                        </div>
                                        {mp.faculty_coordinator ? (
                                            <div className="meta-faculty-line">
                                                <span className="meta-faculty-label">Faculty:</span> {mp.faculty_coordinator}
                                            </div>
                                        ) : null}
                                    </div>
                                </Col>
                            )}
                        </Row>
                    </div>

                    <div className="row">
                        <div className="event_desc">
                            {mp.desc}
                        </div>

                        {Array.isArray(mp.rulebook_highlights) && mp.rulebook_highlights.length > 0 && (
                            <div className="event-rulebook-highlights">
                                <div className="rulebook-highlights-head">
                                    <span className="rulebook-highlights-title">Official Rulebook Highlights</span>
                                    {mp.rulebook_section ? (
                                        <span className="rulebook-highlights-section">
                                            {mp.rulebook_section}
                                            {mp.rulebook_page ? ` · p.${mp.rulebook_page}` : ""}
                                        </span>
                                    ) : null}
                                </div>
                                <dl className="rulebook-highlights-list">
                                    {mp.rulebook_highlights.map((item, idx) => (
                                        <div className="rulebook-highlight-item" key={item.label || idx}>
                                            <dt>{item.label}</dt>
                                            <dd>{item.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        )}

                        {faqitems.length > 0 && (
                            <div className="accordion accordion-flush eventac px-4" id={`accordion-${props.eventid}`}>
                                {faqitems}
                            </div>
                        )}
                    </div>

                    <div className="btn-row">
                        {mp.is_active === false ? (
                            <ButtonWithIcon disabled>
                                Registration Paused for {mp.title}
                            </ButtonWithIcon>
                        ) : (
                            <ButtonWithIcon onClick={handleRegisterClick}>
                                Register for {mp.title}
                            </ButtonWithIcon>
                        )}
                        {getEventRulebookUrl(mp) && (
                            <a
                                href={getEventRulebookUrl(mp)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-rulebook"
                                aria-label={`Open Event Rulebook for ${mp.title}${mp.rulebook_section ? ` — ${mp.rulebook_section}` : ""}`}
                            >
                                <FileText size={16} aria-hidden="true" />
                                <span>Event Rulebook</span>
                                {mp.rulebook_page ? (
                                    <span className="btn-rulebook-page">p.{mp.rulebook_page}</span>
                                ) : null}
                                <ExternalLink size={14} className="btn-rulebook-ext" aria-hidden="true" />
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default EventCard;
