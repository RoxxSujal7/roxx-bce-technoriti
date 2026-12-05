import { useState, useMemo, useEffect, lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import TitleJumbotron from "../components/Title_Jumbotron";
import { events_page_subtitle } from '../content/subtitle_texts';
import EventCard from "../components/event_card";
import {
    EVENT_CATEGORIES,
    competitionsList,
    getLensSlides,
    getCinematicItems,
    groupCompetitionsByCategory,
    mergeCompetitionsWithDb,
} from "../content/events";
import ButtonWithIcon from "../components/ui/ButtonWithIcon";
import { CinematicList } from "../components/CinematicList";
import { Container } from "react-bootstrap";
import { useTheme } from "../context/ThemeContext";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import { fetchPublicCompetitionsCatalog, isSupabaseConfigured } from "../lib/supabaseClient";
import './Events.scss';

const CurvedLensCarousel = lazy(() => import("../components/CurvedLensCarousel"));
const PHONE_MEDIA_QUERY = "(max-width: 767px)";

function getIsPhoneViewport() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return false;
    }
    return Boolean(window.matchMedia(PHONE_MEDIA_QUERY)?.matches);
}

const CATEGORIES = [
    { id: "all", code: null, label: "All Competitions" },
    ...EVENT_CATEGORIES,
];

function Events() {
    const { isLight } = useTheme();
    const [liveCompetitions, setLiveCompetitions] = useState(competitionsList);
    const [catalogNotice, setCatalogNotice] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedQuery, setDebouncedQuery] = useState("");
    const [viewMode, setViewMode] = useState("cinematic"); // 'cinematic' | 'carousel'
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedCompId, setSelectedCompId] = useState(null);
    const [isPhone, setIsPhone] = useState(getIsPhoneViewport);

    useEffect(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
            return undefined;
        }
        const mql = window.matchMedia(PHONE_MEDIA_QUERY);
        if (!mql) return undefined;
        const update = (e) => setIsPhone(Boolean(e?.matches));
        setIsPhone(Boolean(mql.matches));
        if (typeof mql.addEventListener === "function") {
            mql.addEventListener("change", update);
            return () => mql.removeEventListener?.("change", update);
        }
        if (typeof mql.addListener === "function") {
            mql.addListener(update);
            return () => mql.removeListener?.(update);
        }
        return undefined;
    }, []);

    useEffect(() => {
        if (!isSupabaseConfigured) {
            setCatalogNotice("Schedule and fees may change. Official updates will be published soon.");
            return undefined;
        }
        let mounted = true;
        fetchPublicCompetitionsCatalog()
            .then(({ data, error }) => {
                if (!mounted) return;
                if (error) {
                    setCatalogNotice("Live competition catalog could not be refreshed; showing archived schedule & fees.");
                    return;
                }
                if (!Array.isArray(data) || data.length === 0) return;
                setCatalogNotice("");
                setLiveCompetitions(mergeCompetitionsWithDb(data));
            })
            .catch(() => {
                if (mounted) {
                    setCatalogNotice("Live competition catalog could not be refreshed; showing archived schedule & fees.");
                }
            });
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedQuery(searchQuery), 160);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const filteredCompetitions = useMemo(() => {
        const q = debouncedQuery.trim().toLowerCase();
        return liveCompetitions.filter((comp) => {
            const matchesCategory =
                selectedCategory === "all" || comp.category_id === selectedCategory;
            const matchesSearch =
                q === "" ||
                (comp.title || "").toLowerCase().includes(q) ||
                (comp.desc || "").toLowerCase().includes(q) ||
                (comp.category || "").toLowerCase().includes(q) ||
                (comp.venue || "").toLowerCase().includes(q) ||
                (comp.coordinator || "").toLowerCase().includes(q);
            return matchesCategory && matchesSearch;
        });
    }, [liveCompetitions, selectedCategory, debouncedQuery]);

    const groupedCompetitions = useMemo(() => {
        return groupCompetitionsByCategory(filteredCompetitions);
    }, [filteredCompetitions]);

    const lensSlides = useMemo(() => {
        return getLensSlides(filteredCompetitions);
    }, [filteredCompetitions]);

    // Reset slide index & selected event when category or search changes
    useEffect(() => {
        setCurrentIndex(0);
        setSelectedCompId(null);
    }, [selectedCategory, debouncedQuery]);

    // Keep currentIndex valid for carousel
    useEffect(() => {
        if (filteredCompetitions.length > 0 && currentIndex >= filteredCompetitions.length) {
            setCurrentIndex(filteredCompetitions.length - 1);
        }
    }, [filteredCompetitions.length, currentIndex]);

    const currentComp = filteredCompetitions[currentIndex];
    const selectedComp = selectedCompId
        ? filteredCompetitions.find((c) => c.id === selectedCompId)
        : null;

    return (
        <div className="Events">
            <TitleJumbotron
                bigHeader={"Discover"}
                bigHeaderCaps={"TECHNORITI '27"}
                subtitle={events_page_subtitle}
            />

            <ThemedGravityStars count={180}>
            <Container className="events-filter-section">
                {/* View Mode Selector: Exactly Two Modes + Timeline Link */}
                <div className="view-mode-selector-wrap mb-4 d-flex flex-wrap align-items-center justify-content-center gap-3">
                    <div className="view-mode-selector" role="group" aria-label="Event display mode">
                        <button
                            type="button"
                            className={`view-mode-btn ${viewMode === 'cinematic' ? 'active' : ''}`}
                            onClick={() => setViewMode('cinematic')}
                            aria-pressed={viewMode === 'cinematic'}
                        >
                            <span className="btn-icon">☰</span> CINEMATIC LIST
                        </button>
                        <button
                            type="button"
                            className={`view-mode-btn ${viewMode === 'carousel' ? 'active' : ''}`}
                            onClick={() => setViewMode('carousel')}
                            aria-pressed={viewMode === 'carousel'}
                        >
                            <span className="btn-icon">⇄</span> CURVED LENS
                        </button>
                    </div>
                    <Link
                        to="/events/timeline"
                        className="filter-pill text-decoration-none d-inline-flex align-items-center gap-2"
                    >
                        <span aria-hidden="true">⏱</span> Event Timeline
                    </Link>
                </div>

                {/* Search Bar */}
                <div className="search-input-wrap mb-4">
                    <input
                        type="text"
                        placeholder="Search 26 competitions (e.g. Hackathon, Robo Sumo, Bridge It, BGMI)..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Search competitions"
                    />
                </div>

                {/* Category Pills */}
                <div className="filter-pills-container" role="group" aria-label="Competition categories">
                    {CATEGORIES.map((cat) => {
                        const count =
                            cat.id === "all"
                                ? liveCompetitions.length
                                : liveCompetitions.filter((c) => c.category_id === cat.id).length;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                aria-pressed={selectedCategory === cat.id}
                                className={`filter-pill ${selectedCategory === cat.id ? "active" : ""}`}
                                onClick={() => setSelectedCategory(cat.id)}
                            >
                                {cat.code ? `${cat.code} · ${cat.label.toUpperCase()}` : cat.label} ({count})
                            </button>
                        );
                    })}
                </div>

                <div className="events-count-badge" aria-live="polite">
                    Showing {filteredCompetitions.length} of {liveCompetitions.length} Competitions
                    {viewMode === "cinematic" && (
                        <span className="cinematic-view-hint" style={{ color: "var(--site-accent-bright, #e879f9)", fontWeight: 600 }}> • Expandable Rows • Hover / Tap to preview</span>
                    )}
                    {viewMode === "carousel" && filteredCompetitions.length > 0 && (
                        <span className="carousel-view-hint"> • Curved Lens WebGL • Drag / Flick / Scroll wheel</span>
                    )}
                </div>
            </Container>

            {/* Competitions View */}
            {catalogNotice && (
                <Container className="mb-4">
                    <div role="status" className="alert alert-warning mb-0 small">
                        {catalogNotice}
                    </div>
                </Container>
            )}
            {filteredCompetitions.length === 0 ? (
                <Container className="text-center py-5">
                    <h4 style={{ color: "var(--site-fg-subtle, #aaaaaa)" }}>No competitions found matching "{searchQuery}".</h4>
                    <ButtonWithIcon
                        className="mt-3"
                        onClick={() => {
                            setSelectedCategory("all");
                            setSearchQuery("");
                        }}
                    >
                        Reset Filters
                    </ButtonWithIcon>
                </Container>
            ) : viewMode === "cinematic" ? (
                /* CINEMATIC LIST VIEW GROUPED BY CATEGORY */
                <Container className="cinematic-view-container pb-5">
                    {groupedCompetitions.map((group) => {
                        const groupItems = getCinematicItems(group.items);
                        const groupSelectedComp = selectedComp && selectedComp.category_id === group.id
                            ? selectedComp
                            : null;
                        return (
                            <section
                                key={group.id}
                                className="events-category-section mb-5"
                                aria-labelledby={`cat-heading-${group.id}`}
                            >
                                <div className="events-category-header d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                                    <div className="d-flex align-items-center gap-3">
                                        <span className="events-category-code">{group.code}</span>
                                        <h2 id={`cat-heading-${group.id}`} className="events-category-title m-0">
                                            {group.label}
                                        </h2>
                                    </div>
                                    <span className="events-category-count">
                                        {group.items.length} {group.items.length === 1 ? "Event" : "Events"}
                                    </span>
                                </div>

                                <CinematicList
                                    items={groupItems}
                                    selectedId={selectedCompId}
                                    renderExpandedDetail={
                                        isPhone
                                            ? (item) => {
                                                const comp = group.items.find((c) => c.id === item.rawId);
                                                if (!comp) return null;
                                                return (
                                                    <div className="cinematic-selected-detail">
                                                        <div className="cinematic-selected-header d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                                                            <div>
                                                                <span className="cinematic-selected-eyebrow">
                                                                    {group.code} — {group.label} • Full Rules &amp; Registration
                                                                </span>
                                                                <h3 className="cinematic-selected-title">
                                                                    {comp.title}
                                                                </h3>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-light"
                                                                onClick={() => setSelectedCompId(null)}
                                                                style={{
                                                                    borderRadius: "20px",
                                                                    padding: "8px 18px",
                                                                    minHeight: "44px",
                                                                }}
                                                            >
                                                                ✕ Close Details
                                                            </button>
                                                        </div>
                                                        <div className="selected-event-card-wrap">
                                                            <EventCard eventid={comp.id} competition={comp} key={comp.id} />
                                                        </div>
                                                    </div>
                                                );
                                            }
                                            : undefined
                                    }
                                    onItemSelect={(item) =>
                                        setSelectedCompId((prev) => (prev === item.rawId ? null : item.rawId))
                                    }
                                />

                                {/* Selected Competition Detail Drawer / Card (768px+ desktop/tablet) */}
                                {!isPhone && groupSelectedComp && (
                                    <div className="cinematic-selected-detail mt-4">
                                        <div className="cinematic-selected-header d-flex justify-content-between align-items-center mb-4 flex-wrap">
                                            <div>
                                                <span className="cinematic-selected-eyebrow">
                                                    {group.code} — {group.label} • Full Rules &amp; Registration
                                                </span>
                                                <h3 className="cinematic-selected-title">
                                                    {groupSelectedComp.title}
                                                </h3>
                                            </div>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-light mt-2 mt-md-0"
                                                onClick={() => setSelectedCompId(null)}
                                                style={{
                                                    borderRadius: "20px",
                                                    padding: "6px 18px",
                                                }}
                                            >
                                                ✕ Close Details
                                            </button>
                                        </div>
                                        <div className="selected-event-card-wrap">
                                            <EventCard eventid={groupSelectedComp.id} competition={groupSelectedComp} key={groupSelectedComp.id} />
                                        </div>
                                    </div>
                                )}
                            </section>
                        );
                    })}
                </Container>
            ) : (
                /* CurvedLensCarousel WebGL View */
                <div className="curved-lens-carousel-section pb-5">
                    <div
                        className="curved-lens-viewport"
                        style={{
                            position: "relative",
                            width: "100%",
                            height: "76vh",
                            minHeight: "580px",
                            maxHeight: "760px",
                            overflow: "hidden",
                            borderTop: "1px solid var(--site-border, rgba(255,255,255,0.1))",
                            borderBottom: "1px solid var(--site-border, rgba(255,255,255,0.1))"
                        }}
                    >
                        <Suspense fallback={<div className="d-flex align-items-center justify-content-center h-100 text-white-50">Loading 3D Lens...</div>}>
                            <CurvedLensCarousel
                                slides={lensSlides}
                                label="TECHNORITI '27"
                                bend={0.55}
                                background={isLight ? "#f4f1f8" : "#040208"}
                                ink={isLight ? "#14111a" : "#ffffff"}
                                height="100%"
                                onChange={(idx) => setCurrentIndex(idx)}
                            />
                        </Suspense>
                    </div>

                    {currentComp && (
                        <Container className="mt-5">
                            <div
                                className="d-flex justify-content-between align-items-center mb-4 flex-wrap"
                                style={{
                                    borderBottom: "1px solid var(--site-border, rgba(255,255,255,0.1))",
                                    paddingBottom: "1rem"
                                }}
                            >
                                <div>
                                    <span style={{ color: "var(--site-cyan, #00ffff)", fontSize: "0.85rem", letterSpacing: "1.5px", textTransform: "uppercase", fontWeight: 700 }}>
                                        Active Selected Arena • {currentIndex + 1} of {filteredCompetitions.length}
                                    </span>
                                    <h2 style={{ color: "var(--site-fg, #ffffff)", margin: "4px 0 0 0", fontWeight: 800, fontFamily: "'Poppins', sans-serif" }}>
                                        {currentComp.title}
                                    </h2>
                                </div>
                                <div className="text-muted small mt-2 mt-md-0">
                                    <span style={{ color: "var(--site-fg-muted, rgba(255,255,255,0.7))" }}>Controls:</span> Drag WebGL canvas • Scroll wheel / trackpad • Arrow keys [←] [→]
                                </div>
                            </div>
                            <div className="carousel-active-card-wrap">
                                <EventCard eventid={currentComp.id} competition={currentComp} key={currentComp.id} />
                            </div>
                        </Container>
                    )}
                </div>
            )}

            <div className='emptybox'></div>
            </ThemedGravityStars>
        </div>
    );
}

export default Events;