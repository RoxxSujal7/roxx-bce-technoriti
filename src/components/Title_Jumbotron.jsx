import { useEffect, useRef } from 'react';
import './Title_Jumbotron.scss';
import { BsArrowDownCircle } from 'react-icons/bs';
import { useMotion } from '../context/MotionContext';
import { useTheme } from '../context/ThemeContext';

const DARK_HERO_VIDEO = '/140733-775596128_medium.mp4';
const LIGHT_HERO_VIDEO = '/236653.mp4';

const Title_Jumbotron = (props) => {
    const { introStage, isIntroDone } = useMotion();
    const { isLight } = useTheme();
    const darkVideoRef = useRef(null);
    const lightVideoRef = useRef(null);

    useEffect(() => {
        const darkVideo = darkVideoRef.current;
        const lightVideo = lightVideoRef.current;
        const activeVideo = isLight ? lightVideo : darkVideo;
        const inactiveVideo = isLight ? darkVideo : lightVideo;

        const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (prefersReduced) {
            if (darkVideo && typeof darkVideo.pause === 'function') darkVideo.pause();
            if (lightVideo && typeof lightVideo.pause === 'function') lightVideo.pause();
            return undefined;
        }

        if (activeVideo && typeof activeVideo.play === 'function') {
            const playPromise = activeVideo.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {});
            }
        }

        const pauseTimer = window.setTimeout(() => {
            if (inactiveVideo && typeof inactiveVideo.pause === 'function') {
                inactiveVideo.pause();
            }
        }, 580);

        return () => window.clearTimeout(pauseTimer);
    }, [isLight]);
    const slideDown = () => {
        window.scrollTo({
            top: window.innerHeight / 2,
            behavior: 'smooth'
        });
    };

    const heroStageClass = isIntroDone
        ? 'hero-stage-ready'
        : introStage === 'exiting'
            ? 'hero-stage-entering'
            : 'hero-stage-waiting';

    return <div className={`container-fluid title_background ${heroStageClass}`}>
        <div className="hero-video-stack" aria-hidden="true">
            <video
                ref={darkVideoRef}
                className={`hero-bg-video hero-bg-video--dark${!isLight ? ' is-active' : ''}`}
                src={DARK_HERO_VIDEO}
                autoPlay={!isLight}
                loop
                muted
                playsInline
                preload={!isLight ? 'auto' : 'metadata'}
                aria-hidden="true"
                disablePictureInPicture
            />
            <video
                ref={lightVideoRef}
                className={`hero-bg-video hero-bg-video--light${isLight ? ' is-active' : ''}`}
                src={LIGHT_HERO_VIDEO}
                autoPlay={isLight}
                loop
                muted
                playsInline
                preload={isLight ? 'auto' : 'metadata'}
                aria-hidden="true"
                disablePictureInPicture
            />
        </div>
        <div className="row title_tex">
            <div className="col-12 col-md-10 col-lg-8">
                <div className="empty_space_title">
                </div>
                <div className="row synergy_is">
                    <h1 className='synergy_is_text'>
                        {props.bigHeader}
                        {props.bigHeaderCaps ? <span className='visually-hidden'> {props.bigHeaderCaps}</span> : null}
                        {props.collegeLabel ? <span className='visually-hidden'> {props.collegeLabel}</span> : null}
                    </h1>
                </div>
                <div className="row back_dot" aria-hidden="true">
                    <div className="col-12 d-flex flex-column align-items-start hero_title_row p-0">
                        <div className='back_dot_text'>{props.bigHeaderCaps}<span className='dot_color'>.</span></div>
                        {props.collegeLabel && (
                            <div className='hero_college_block'>
                                <span><span className='dot_color'>At</span> Bhagalpur College</span>
                                <span>Of Engineering</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className="row intro_text">
                    <div className="col d-block col-md-8">
                        <div className='introtextpara'>
                            {props.subtitle}
                        </div>
                    </div>
                    <div className="col-md-4 d-none d-md-block spacecol"></div>
                </div>
            </div>
            <div className="col d-none d-md-block">
            </div>
        </div>
        <div className="row icon-bt-row">
            <div className="col icon_col">
                <button
                    type="button"
                    className="down_arrow_icon_span bg-transparent border-0 p-0"
                    onClick={slideDown}
                    aria-label="Scroll down to explore"
                >
                    <BsArrowDownCircle className='down_arrow_icon' aria-hidden="true" />
                </button>
            </div>
        </div>
    </div>
}

export default Title_Jumbotron;