import { useState } from "react";
import "./One_faq_question.scss";

function OneFaqQuestion(props) {
  const [isOpen, setIsOpen] = useState(false);
  const headingid = "heading" + props.id;
  const divid = "collapse" + props.id;
  return (
    <div className="accordion-item eventac">
      <div className="accordion-header eventac container" id={headingid}>
        <button
          type="button"
          className={`accordion-button acbtn eventacbtn${isOpen ? "" : " collapsed"}`}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-controls={divid}
        >
          {props.heading}
        </button>
      </div>
      <div
        id={divid}
        className={`accordion-collapse collapse${isOpen ? " show" : ""} acc eventac`}
        aria-labelledby={headingid}
      >
        <div className="accordion-body acbdy eventac">
          <p>{props.body}</p>
        </div>
      </div>
    </div>
  );
}

export default OneFaqQuestion;
