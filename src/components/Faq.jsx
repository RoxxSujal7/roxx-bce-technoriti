import React from 'react';
import { Container } from 'react-bootstrap';
import { getVisibleFaqs } from '../content/faq';
import { useAuth } from '../context/AuthContext';
import "./Faq.scss";
import OneFaqQuestionHome from "./One_faq_question_home";
import ButtonWithIcon from "./ui/ButtonWithIcon";

const HOMEPAGE_FAQ_LIMIT = 2;

const Faq = ({ className }) => {
  const { prizesVisible } = useAuth();
  const faqitems = getVisibleFaqs(Boolean(prizesVisible)).slice(0, HOMEPAGE_FAQ_LIMIT).map((faq, i) => (
    <OneFaqQuestionHome
      heading={faq.question}
      body={faq.answer}
      id={i}
      key={faq.id || i}
    />
  ));

  return (
    <div className={`faq-wrapper homeac ${className || ''}`}>
      <Container>
        <div className="faq homeac">
          <div className="faq-header-row">
            <h1 className="faq-heading">
              Faq<span className="dot_color">.</span>
            </h1>
            <ButtonWithIcon to="/faq" className="faq-view-all-btn">
              View All FAQs
            </ButtonWithIcon>
          </div>
          <div className="accordion accordion-flush homeac" id="accordionExample">
            {faqitems}
          </div>
        </div>
      </Container>
    </div>
  );
};

export default Faq;
