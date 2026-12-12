import React, { useEffect, useState } from "react";
import { useAdaptiveVideoSrc } from "../../lib/videoPlayback";

export interface AdaptiveVideoProps {
  videoSrc?: string;
  poster?: string;
  active?: boolean;
  className?: string;
  alt?: string;
  imgLoading?: "lazy" | "eager";
  ariaHidden?: boolean;
  onImgError?: React.ReactEventHandler<HTMLImageElement>;
  draggable?: boolean;
}

/**
 * Network-aware showcase video player.
 * Uses HQ `-showcase.mp4` on fast/4G connections, seamlessly switches to `-lite.mp4`
 * on 3G / slow links or sustained buffering stalls, and falls back to the WebP poster
 * on 2G / Save-Data or inactive viewports.
 */
export function AdaptiveVideo({
  videoSrc,
  poster,
  active = true,
  className,
  alt = "",
  imgLoading = "lazy",
  ariaHidden = true,
  onImgError,
  draggable,
}: AdaptiveVideoProps) {
  const { src: adaptiveSrc, videoHandlers } = useAdaptiveVideoSrc(videoSrc);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setVideoFailed(false);
  }, [adaptiveSrc]);

  if (active && adaptiveSrc && !videoFailed) {
    return (
      <video
        key={adaptiveSrc}
        src={adaptiveSrc}
        poster={poster || undefined}
        autoPlay
        muted
        loop
        playsInline
        disablePictureInPicture
        controls={false}
        preload="metadata"
        aria-hidden={ariaHidden || undefined}
        onError={() => setVideoFailed(true)}
        className={className}
        {...videoHandlers}
      />
    );
  }

  if (!poster) return null;

  return (
    <img
      src={poster}
      alt={alt}
      loading={imgLoading}
      decoding="async"
      draggable={draggable}
      aria-hidden={ariaHidden || undefined}
      onError={onImgError}
      className={className}
    />
  );
}

export default AdaptiveVideo;
