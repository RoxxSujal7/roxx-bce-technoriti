import { useEffect, useRef } from 'react';
import './Title_Jumbotron.scss';
import { useMotion } from '../context/MotionContext';
import { useTheme } from '../context/ThemeContext';
import { TechnoritiWordmark } from './TechnoritiLogo';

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
    const { introStage, isIntroDone, useStaticFallback } = useMotion();
    const { isLight } = useTheme();
    const stackRef = useRef(null);
    const darkVideoRef = useRef(null);
    const lightVideoRef = useRef(null);
    const customVideoRef = useRef(null);
    const hasMountedRef = useRef(false);
    const heroVideo = props.heroVideo;
    const hasCustomVideo = Boolean(heroVideo?.mp4);
    const saveData =
        typeof navigator !== 'undefined' &&
        Boolean(navigator.connection && navigator.connection.saveData);

    useEffect(() => {
        if (useStaticFallback) {
            return undefined;
        }
        const stack = stackRef.current;
        const darkVideo = darkVideoRef.current;
        const lightVideo = lightVideoRef.current;
        const customVideo = customVideoRef.current;
        const activeVideo = hasCustomVideo ? customVideo : (isLight ? lightVideo : darkVideo);

        const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (prefersReduced || saveData) {
            safePause(darkVideo);
            safePause(lightVideo);
            safePause(customVideo);
            return undefined;
        }

        let inView = true;

        const syncPlayback = (forcePlayActive = false) => {
            if (inView && !document.hidden) {
                if (forcePlayActive) {
                    safePlay(activeVideo);
                }
            } else {
                safePause(darkVideo);
                safePause(lightVideo);
                safePause(customVideo);
            }
        };

        if (hasMountedRef.current) {
            syncPlayback(true);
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
            io?.disconnect();
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [isLight, saveData, hasCustomVideo, useStaticFallback]);

    const heroStageClass = isIntroDone
        ? 'hero-stage-ready'
        : introStage === 'exiting'
            ? 'hero-stage-entering'
            : 'hero-stage-waiting';

    const staticPosterSrc = hasCustomVideo
        ? (heroVideo.poster || (isLight ? LIGHT_POSTER : DARK_POSTER))
        : (isLight ? LIGHT_POSTER : DARK_POSTER);

    return <div className={`container-fluid title_background ${heroStageClass}${hasCustomVideo ? ' has-custom-hero-video' : ''}${props.collegeLabel ? ' title_background--home' : ''}`}>
        <div ref={stackRef} className="hero-video-stack" aria-hidden="true">
            {useStaticFallback ? (
                <img
                    key={hasCustomVideo ? 'custom-static' : (isLight ? 'light-static' : 'dark-static')}
                    src={staticPosterSrc}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    className={`hero-bg-video hero-bg-static ${hasCustomVideo ? 'hero-bg-video--custom' : (isLight ? 'hero-bg-video--light' : 'hero-bg-video--dark')} is-active`}
                />
            ) : hasCustomVideo ? (
                <video
                    key="custom"
                    ref={customVideoRef}
                    className="hero-bg-video hero-bg-video--custom is-active"
                    poster={heroVideo.poster}
                    autoPlay={!saveData}
                    loop
                    muted
                    playsInline
                    preload={saveData ? 'none' : 'auto'}
                    aria-hidden="true"
                    disablePictureInPicture
                >
                    <source src={heroVideo.mp4} type="video/mp4" />
                </video>
            ) : !isLight ? (
                <video
                    key="dark"
                    ref={darkVideoRef}
                    className="hero-bg-video hero-bg-video--dark is-active"
                    poster={DARK_POSTER}
                    autoPlay={!saveData}
                    loop
                    muted
                    playsInline
                    preload={saveData ? 'none' : 'auto'}
                    aria-hidden="true"
                    disablePictureInPicture
                >
                    <source src={DARK_WEBM} type="video/webm" />
                    <source src={DARK_MP4} type="video/mp4" />
                </video>
            ) : (
                <video
                    key="light"
                    ref={lightVideoRef}
                    className="hero-bg-video hero-bg-video--light is-active"
                    poster={LIGHT_POSTER}
                    autoPlay={!saveData}
                    loop
                    muted
                    playsInline
                    preload={saveData ? 'none' : 'auto'}
                    aria-hidden="true"
                    disablePictureInPicture
                >
                    <source src={LIGHT_MP4} type="video/mp4" />
                </video>
            )}
        </div>
        <div className="row title_tex g-0">
            <div className="col-12 col-md-10 col-lg-8 hero_text_column">
                <div className="empty_space_title">
                </div>
                <div className="synergy_is">
                    <h1 className='synergy_is_text'>
                        {props.useBrandWordmark ? (
                            <>
                                <span className='visually-hidden'>
                                    {props.bigHeader}
                                    {props.bigHeaderCaps ? ` ${props.bigHeaderCaps}` : ''}
                                    {props.collegeLabel ? ` ${props.collegeLabel}` : ''}
                                </span>
                                <TechnoritiWordmark
                                    segment="title"
                                    className="hero_brand_wordmark hero_brand_wordmark--title"
                                    ariaHidden
                                />
                            </>
                        ) : (
                            <>
                                <span className='synergy_is_label'>{props.bigHeader}</span>
                                {props.bigHeaderCaps ? <span className='visually-hidden'> {props.bigHeaderCaps}</span> : null}
                                {props.collegeLabel ? <span className='visually-hidden'> {props.collegeLabel}</span> : null}
                            </>
                        )}
                    </h1>
                </div>
                <div className="back_dot" aria-hidden="true">
                    <div className="d-flex flex-column align-items-start hero_title_row">
                        {props.useBrandWordmark ? (
                            <TechnoritiWordmark
                                segment="year"
                                showDot
                                className="hero_brand_wordmark hero_brand_wordmark--year"
                                ariaHidden
                            />
                        ) : (
                            <div className='back_dot_text'>
                                <span className='back_dot_label'>{props.bigHeaderCaps}</span>
                                <span className='dot_color'>.</span>
                            </div>
                        )}
                        {props.collegeLabel && (
                            <div className='hero_college_block'>
                                <span><span className='dot_color'>At</span> <span className='hero_college_line'>Bhagalpur College</span></span>
                                <span className='hero_college_line'>Of Engineering</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className="intro_text">
                    <div className='introtextpara'>
                        {props.subtitle}
                    </div>
                </div>
            </div>
            <div className="col d-none d-md-block">
            </div>
        </div>
    </div>
}

export default Title_Jumbotron;
