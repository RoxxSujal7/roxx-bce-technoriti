export function getAboutUsText(showPrizes = false) {
  return (
    <div className="bs_rich_content">
      <p className="bs_lead_highlight">
        <strong className="bs_text_highlight">TECHNORITI &apos;27</strong> is the annual technical festival of{' '}
        <strong className="bs_text_strong">Bhagalpur College of Engineering</strong>. Established in 1960, BCE Bhagalpur is
        one of eastern India&apos;s oldest engineering institutions.
      </p>

      <p>
        The festival hosts <strong className="bs_text_highlight">26 competitions</strong> spanning Coding &amp;
        Cybersecurity, Robotics &amp; Hardware, Design, Civil &amp; Mechanical, Cultural &amp; Literary, and Esports
        {showPrizes ? (
          <>
            , with a total prize pool exceeding <strong className="bs_text_highlight">₹1,00,000</strong>
          </>
        ) : null}
        .
      </p>

      <p>
        Join us at the BCE Bhagalpur campus in <strong className="bs_text_accent">February 2027</strong> for three days of
        engineering competitions, workshops, and technical showcases.
      </p>
    </div>
  );
}

const about_us_text = getAboutUsText(false);

export const about_college_text = (
  <div className="bs_rich_content">
    <p className="bs_lead_highlight">
      <strong className="bs_text_highlight">Bhagalpur College of Engineering (BCE Bhagalpur)</strong>, founded in{' '}
      1960 at Sabour, Bhagalpur (Bihar – 813210), operates under the{' '}
      <strong className="bs_text_strong">
        Department of Science, Technology &amp; Technical Education, Government of Bihar
      </strong>
      .
    </p>

    <p>
      With departments in Computer Science, Electronics &amp; Communication, Electrical, Mechanical, and Civil
      Engineering, the campus supports active technical clubs, robotics labs, and research projects.
    </p>

    <p>
      In <strong className="bs_text_accent">February 2027</strong>, BCE Bhagalpur welcomes student teams from across the
      country for TECHNORITI &apos;27.
    </p>

    <div className="bs_college_links">
      <a
        href="https://www.bcebhagalpur.ac.in/"
        target="_blank"
        rel="noopener noreferrer"
        className="bs_college_link"
      >
        <span className="bs_college_link_text">Official Website: www.bcebhagalpur.ac.in</span>
        <span className="bs_college_link_arrow" aria-hidden="true">↗</span>
      </a>
      <a
        href="https://journal.bcebhagalpur.ac.in/ojd-database1"
        target="_blank"
        rel="noopener noreferrer"
        className="bs_college_link"
      >
        <span className="bs_college_link_text">Journal Portal: journal.bcebhagalpur.ac.in</span>
        <span className="bs_college_link_arrow" aria-hidden="true">↗</span>
      </a>
    </div>
  </div>
);

export default about_us_text;
