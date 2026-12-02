import TitleJumbotron from "../components/Title_Jumbotron";
import { team_page_subtitle } from '../content/subtitle_texts';
import "./Team.scss";
import { Container } from "react-bootstrap";
import ResponsiveCards from "./ResponsiveCards";
import {
    teams,
    leadershipSections,
    hostelLogistics,
    noticeAttribution,
} from "../content/teams";

const Teams = () => {
    const studentGroup = Array.isArray(teams)
        ? teams.find((t) => t?.group?.includes("Student"))
        : null;

    return (
        <div className="Teams">
            <TitleJumbotron bigHeader={"Meet the Team"} bigHeaderCaps={"TECHNORITI '26"} subtitle={team_page_subtitle} />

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
                                return (
                                    <article
                                        key={`${section.id}-${name || "member"}-${idx}`}
                                        className={`team-leader-card team-leader-card--${section.tier || "grid"}`}
                                    >
                                        {member?.img ? (
                                            <div className="team-leader-portrait-wrap">
                                                <img
                                                    src={member.img}
                                                    alt={name || "Committee member"}
                                                    className="team-leader-portrait"
                                                    loading="lazy"
                                                />
                                            </div>
                                        ) : null}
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

            {/* Hostel Logistics */}
            {Array.isArray(hostelLogistics) && hostelLogistics.length > 0 && (
                <Container className="wrapper my-5">
                    <h2 className="wrapper__heading mb-4">Hostel Logistics<span className="dot_color">.</span></h2>
                    <ResponsiveCards cards={hostelLogistics} />
                </Container>
            )}

            {/* Student Leadership & Coordinators */}
            {studentGroup && Array.isArray(studentGroup.list) && studentGroup.list.length > 0 && (
                <Container className="wrapper my-5">
                    <h2 className="wrapper__heading mb-4">{studentGroup.group}<span className="dot_color">.</span></h2>
                    <ResponsiveCards cards={studentGroup.list} />
                </Container>
            )}

            <div className='emptybox'></div>
        </div>
    );
};

export default Teams;
