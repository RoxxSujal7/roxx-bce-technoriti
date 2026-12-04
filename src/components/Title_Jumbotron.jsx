import { useEffect, useRef, useState } from 'react';
import './Title_Jumbotron.scss';
import { ArrowDownCircle, Volume2, VolumeX } from 'lucide-react';
import { useMotion } from '../context/MotionContext';
import { useTheme } from '../context/ThemeContext';

const DARK_MP4 = '/140733-775596128_medium.mp4';
const DARK_WEBM = '/140733-775596128_medium.webm';
const DARK_POSTER = '/hero-dark-poster.webp';
const LIGHT_MP4 = '/236653.mp4';
const LIGHT_POSTER = '/hero-light-poster.webp';

const safePlay = (video) => {
    if (!video || typeof video.play !== 'function') return;
    try {
        const res = video.play();
        if (res && typeof res.catch === 'function') {
            res.catch(() => {});
        }
    } catch {
        // Ignore media playback errors in headless/test environments
    }
};

const safePause = (video) => {
    if (!video || typeof video.pause !== 'function') return;
    try {
        video.pause();
    } catch {
        // Ignore media pause errors in headless/test environments
    }
};

const Title_Jumbotron = (props) => {
    const { introStage, isIntroDone } = useMotion();
    const { isLight } = useTheme();
    const stackRef = useRef(null);
    const darkVideoRef = useRef(null);
    const lightVideoRef = useRef(null);
    const showcaseVideoRef = useRef(null);
    const hasMountedRef = useRef(false);
    const [showcaseMuted, setShowcaseMuted] = useState(true);
    const showcaseVideo = props.showcaseVideo;
    const hasShowcaseVideo = Boolean(showcaseVideo?.src);
    const saveData =
        typeof navigator !== 'undefined' &&
        Boolean(navigator.connection && navigator.connection.saveData);

    useEffect(() => {
        const stack = stackRef.current;
        const darkVideo = darkVideoRef.current;
        const lightVideo = lightVideoRef.current;
        const showcaseEl = showcaseVideoRef.current;
        const activeVideo = hasShowcaseVideo ? showcaseEl : (isLight ? lightVideo : darkVideo);
        const inactiveVideo = hasShowcaseVideo ? null : (isLight ? darkVideo : lightVideo);

        const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (prefersReduced || saveData) {
            safePause(darkVideo);
            safePause(lightVideo);
            safePause(showcaseEl);
            return undefined;
        }

        let inView = true;
        let pauseTimer = null;

        const syncPlayback = (forcePlayActive = false) => {
            if (inView && !document.hidden) {
                if (forcePlayActive) {
                    safePlay(activeVideo);
                }
            } else {
                safePause(darkVideo);
                safePause(lightVideo);
                safePause(showcaseEl);
            }
        };

        if (hasMountedRef.current) {
            syncPlayback(true);
            if (inactiveVideo) {
                pauseTimer = window.setTimeout(() => {
                    safePause(inactiveVideo);
                }, 580);
            }
        } else {
            hasMountedRef.current = true;
        }

        let io;
        if (stack && typeof IntersectionObserver !== 'undefined') {
            io = new IntersectionObserver(
                (entries) => {
                    inView = entries[0] ? entries[0].isIntersecting : true;
                    syncPlayback(inView);
                },
                { rootMargin: '80px 0px' }
            );
            io.observe(stack);
        }

        const onVisibilityChange = () => syncPlayback(!document.hidden);
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            if (pauseTimer) window.clearTimeout(pauseTimer);
            io?.disconnect();
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [isLight, saveData, hasShowcaseVideo]);

    const toggleShowcaseAudio = () => {
        const videoEl = showcaseVideoRef.current;
        const nextMuted = !showcaseMuted;
        if (videoEl) {
            videoEl.muted = nextMuted;
            if (!nextMuted) {
                safePlay(videoEl);
            }
        }
        setShowcaseMuted(nextMuted);
    };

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

    return <div className={`container-fluid title_background ${heroStageClass}${hasShowcaseVideo ? ' has-showcase-video' : ''}`}>
        {!hasShowcaseVideo ? (
            <div ref={stackRef} className="hero-video-stack" aria-hidden="true">
                <video
                    ref={darkVideoRef}
                    className={`hero-bg-video hero-bg-video--dark${!isLight ? ' is-active' : ''}`}
                    poster={DARK_POSTER}
                    autoPlay={!saveData && !isLight}
                    loop
                    muted
                    playsInline
                    preload={saveData ? 'none' : !isLight ? 'auto' : 'metadata'}
                    aria-hidden="true"
                    disablePictureInPicture
                >
                    <source src={DARK_WEBM} type="video/webm" />
                    <source src={DARK_MP4} type="video/mp4" />
                </video>
                <video
                    ref={lightVideoRef}
                    className={`hero-bg-video hero-bg-video--light${isLight ? ' is-active' : ''}`}
                    poster={LIGHT_POSTER}
                    autoPlay={!saveData && isLight}
                    loop
                    muted
                    playsInline
                    preload={saveData ? 'none' : isLight ? 'auto' : 'metadata'}
                    aria-hidden="true"
                    disablePictureInPicture
                >
                    <source src={LIGHT_MP4} type="video/mp4" />
                </video>
            </div>
        ) : (
            <div className="hero-showcase-ambient" aria-hidden="true" />
        )}
        <div className={hasShowcaseVideo ? 'hero-showcase-layout' : 'row title_tex'}>
            <div className={hasShowcaseVideo ? 'hero-showcase-copy' : 'col-12 col-md-10 col-lg-8'}>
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
                    <div className={hasShowcaseVideo ? 'col-12 p-0' : 'col d-block col-md-8'}>
                        <div className='introtextpara'>
                            {props.subtitle}
                        </div>
                    </div>
                    {!hasShowcaseVideo && <div className="col-md-4 d-none d-md-block spacecol"></div>}
                </div>
            </div>
            {hasShowcaseVideo ? (
                <div className="hero-showcase-col">
                    <div ref={stackRef} className="hero-showcase-frame">
                        <video
                            ref={showcaseVideoRef}
                            className="hero-showcase-video"
                            poster={showcaseVideo.poster}
                            autoPlay={!saveData}
                            loop
                            muted={showcaseMuted}
                            playsInline
                            preload={saveData ? 'none' : 'auto'}
                            aria-label={showcaseVideo.label || 'Campus aerial video'}
                            disablePictureInPicture
                        >
                            <source src={showcaseVideo.src} type="video/mp4" />
                        </video>
                        <div className="hero-showcase-overlay" aria-hidden="true" />
                        <div className="hero-showcase-bar">
                            {showcaseVideo.label && (
                                <span className="hero-showcase-badge">{showcaseVideo.label}</span>
                            )}
                            <button
                                type="button"
                                className="hero-showcase-audio-btn"
                                onClick={toggleShowcaseAudio}
                                aria-label={showcaseMuted ? 'Unmute campus video' : 'Mute campus video'}
                                title={showcaseMuted ? 'Unmute video' : 'Mute video'}
                            >
                                {showcaseMuted ? (
                                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="col d-none d-md-block">
                </div>
            )}
        </div>
        <div className="row icon-bt-row">
            <div className="col icon_col">
                <button
                    type="button"
                    className="down_arrow_icon_span bg-transparent border-0 p-0"
                    onClick={slideDown}
                    aria-label="Scroll down to explore"
                >
                    <ArrowDownCircle className='down_arrow_icon' aria-hidden="true" />
                </button>
            </div>
        </div>
    </div>
}

export default Title_Jumbotron;
