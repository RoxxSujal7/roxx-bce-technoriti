import { useState } from "react";
import "./One_faq_question_home.scss";

function OneFaqQuestionHome(props) {
  const [isOpen, setIsOpen] = useState(false);
  const headingid = "heading" + props.id;
  const divid = "collapse" + props.id;
  return (
    <div className="accordion-item homeac">
      <div className="accordion-header container homeac" id={headingid}>
        <button
          type="button"
          className={`accordion-button acbtn homeacbtn${isOpen ? "" : " collapsed"}`}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-controls={divid}
        >
          {props.heading}
        </button>
      </div>
      <div
        id={divid}
        className={`accordion-collapse collapse${isOpen ? " show" : ""} acc homeac`}
        aria-labelledby={headingid}
      >
        <div className="accordion-body acbdy homeac">
          <p>{props.body}</p>
        </div>
      </div>
    </div>
  );
}

export default OneFaqQuestionHome;
