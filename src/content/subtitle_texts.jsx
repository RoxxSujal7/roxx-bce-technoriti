export const homepage_subtitle = "Annual technical festival of Bhagalpur College of Engineering · February 2027.";
export const team_page_subtitle = "Faculty mentors, convenors, developers, and student coordinators behind Technoriti '27.";
export const events_page_subtitle = "26 competitions across Coding, Robotics, Design & Civil, Cultural & Esports.";
export const events_page_subtitle_with_prizes = "26 competitions across Coding, Robotics, Design & Civil, Cultural & Esports · ₹1,00,000+ prize pool.";

export function getEventsPageSubtitle(showPrizes = false) {
  return showPrizes ? events_page_subtitle_with_prizes : events_page_subtitle;
}
