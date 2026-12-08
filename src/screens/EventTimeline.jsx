import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import TitleJumbotron from "../components/Title_Jumbotron";
import Timeline from "../components/ui/timeline-02";
import ButtonWithIcon from "../components/ui/ButtonWithIcon";
import { Button } from "../components/ui/button";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import { useAuth } from "../context/AuthContext";
import { isRegistrationOpen } from "../lib/supabaseClient";
import { branches, timelineEvents } from "../content/event_timeline";
import "./Events.scss";

function EventTimeline() {
  const { session, registrationOpen: ctxRegOpen } = useAuth();
  const registrationOpen = typeof ctxRegOpen === "boolean" ? ctxRegOpen : isRegistrationOpen();
  const [selectedBranch, setSelectedBranch] = useState("all");
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Event Timeline | TECHNORITI '27";
    return () => {
      document.title = previousTitle;
    };
  }, []);

  const branchCounts = useMemo(() => {
    const counts = { all: timelineEvents.length };
    for (const ev of timelineEvents) {
      counts[ev.branch] = (counts[ev.branch] || 0) + 1;
    }
    return counts;
  }, []);

  const filteredEvents = useMemo(() => {
    if (selectedBranch === "all") {
      return timelineEvents;
    }
    return timelineEvents.filter((ev) => ev.branch === selectedBranch);
  }, [selectedBranch]);

  return (
    <div className="Events">
      <TitleJumbotron
        bigHeader="Event"
        bigHeaderCaps="TIMELINE"
        subtitle="Explore TECHNORITI '27 events branch by branch — from autonomous robotics and hackathons to civil builds and cultural showcases."
      />

      <section
        aria-label="Branch-wise event timeline"
        className="technoriti-timeline-shell py-12 md:py-16 bg-background overflow-x-clip"
      >
        <ThemedGravityStars count={180}>
        <div className="max-w-7xl mx-auto !px-4 md:!px-8 lg:!px-16">
          {/* Branch Pill Filter Row */}
          <div className="mb-8">
            <div
              role="group"
              aria-label="Filter events by branch"
              className="flex [flex-wrap:nowrap] sm:!flex-wrap sm:justify-center [gap:0.625rem] overflow-x-auto no-scrollbar py-2 px-2"
            >
              {branches.map((branch) => {
                const isActive = selectedBranch === branch.key;
                const count = branchCounts[branch.key] || 0;
                return (
                  <Button
                    key={branch.key}
                    type="button"
                    variant="outline"
                    aria-pressed={isActive}
                    onClick={() => setSelectedBranch(branch.key)}
                    className={
                      isActive
                        ? "rounded-full shrink-0 !px-5 whitespace-nowrap border-solid border-[1px] !border-[#93a6ff] !bg-[#485ce0] text-white font-semibold shadow-[0_0_16px_rgba(96,113,228,0.45)] hover:!bg-[#485ce0]/90 focus-visible:ring-[#93a6ff] transition-colors duration-200 motion-reduce:transition-none"
                        : "rounded-full shrink-0 !px-5 whitespace-nowrap border-solid border-[1px] !border-white/30 bg-[#151518] text-white/80 hover:text-white hover:!border-[#6071e4] hover:bg-[#6071e4]/20 focus-visible:ring-[#93a6ff] transition-colors duration-200 motion-reduce:transition-none"
                    }
                  >
                    {branch.label} ({count})
                  </Button>
                );
              })}
            </div>
            <p
              className="text-center text-sm text-white/70 mt-3 mb-0"
              aria-live="polite"
              aria-atomic="true"
            >
              Showing {filteredEvents.length} of {timelineEvents.length} Events
            </p>
          </div>

          {/* Animated Branch Swap + Timeline (key remounts at index 0) */}
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedBranch}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -20 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.1 }
                  : { duration: 0.4, ease: "easeInOut" }
              }
            >
              {filteredEvents.length > 0 ? (
                <Timeline key={selectedBranch} items={filteredEvents} />
              ) : (
                <p className="text-center text-white/70 py-12">
                  No events found for this branch.
                </p>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Bottom Navigation & Registration CTA */}
          <div className="mt-14 pt-8 border-x-0 border-b-0 border-t border-solid border-white/10 flex flex-col sm:!flex-row items-center justify-between [gap:1rem]">
            <Link
              to="/events"
              className="inline-flex items-center [gap:0.5rem] min-h-[44px] py-2 text-sm font-medium text-[var(--text)] hover:text-[var(--accent-2)] transition-colors duration-200 motion-reduce:transition-none no-underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to All 26 Arenas
            </Link>

            <ButtonWithIcon
              to={
                session
                  ? registrationOpen
                    ? "/register"
                    : "/dashboard"
                  : registrationOpen
                    ? "/register"
                    : "/signin"
              }
            >
              {session
                ? registrationOpen
                  ? "Participate in TECHNORITI '27"
                  : "Open My Dashboard"
                : registrationOpen
                  ? "Register for TECHNORITI '27"
                  : "Participant Sign In"}
            </ButtonWithIcon>
          </div>
        </div>
        </ThemedGravityStars>
      </section>

      <div className="emptybox"></div>
    </div>
  );
}

export default EventTimeline;
