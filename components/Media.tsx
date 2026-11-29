/* eslint-disable @next/next/no-img-element */
import Image from "next/image";
import { instagramDefaultRatio, isOptimizableImageHost, mediaInfo } from "../lib/core/media";

interface Props {
  url: string;
  alt: string;
  className?: string;
  /** Mode kartu/thumbnail: video & embed tampil sebagai ubin, bukan player. */
  preview?: boolean;
  priority?: boolean;
  sizes?: string;
  autoplay?: boolean;
  muted?: boolean;
  /**
   * Rasio pilihan admin (CSS aspect-ratio, mis. "4 / 5"). Bila kosong ("Otomatis"):
   * Instagram memakai rasio aslinya (post 4:5, Reels 9:16), lainnya memakai `fallbackRatio`.
   */
  ratio?: string;
  /** Rasio bawaan konteks (kartu, sampul, galeri) saat `ratio` kosong. Default 4/3. */
  fallbackRatio?: string;
}

/**
 * Render media dari URL CMS. Gambar dari host terdaftar dioptimasi next/image;
 * host lain (pinimg, dsb.) memakai <img> dengan dimensi tetap agar tidak menggeser layout.
 * Tautan Instagram hanya menampilkan foto/videonya (header, keterangan, dan footer widget dipangkas).
 */
export function Media({ url, alt, className, preview, priority, sizes = "(max-width: 900px) 100vw, 50vw", autoplay, muted = true, ratio, fallbackRatio = "4 / 3" }: Props) {
  const info = mediaInfo(url);
  const r = ratio ?? (info.kind === "instagram" ? instagramDefaultRatio(info.igType) : fallbackRatio);
  const box = { aspectRatio: r, width: "100%", objectFit: "cover" as const };

  if (info.kind === "image") {
    if (isOptimizableImageHost(info.src)) {
      return (
        <span style={{ position: "relative", display: "block", aspectRatio: r, width: "100%" }}>
          <Image src={info.src} alt={alt} fill sizes={sizes} className={className} style={{ objectFit: "cover" }} priority={priority} />
        </span>
      );
    }
    return <img src={info.src} alt={alt} className={className} style={box} loading={priority ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" />;
  }

  if (info.kind === "instagram") {
    if (preview) {
      return (
        <div className="media-link-preview" style={{ aspectRatio: r }} role="img" aria-label={`${alt} (Instagram)`}>
          ▶ {info.igType === "reel" ? "Reels Instagram" : "Postingan Instagram"}
        </div>
      );
    }
    return (
      <div className={`ig-media${className ? ` ${className}` : ""}`} style={{ aspectRatio: r }}>
        <iframe
          className="ig-media__frame"
          src={info.embedUrl}
          title={alt}
          loading="lazy"
          scrolling="no"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  if (info.kind === "youtube" && preview) {
    return <img src={info.previewUrl} alt={`${alt} (thumbnail video)`} className={className} style={box} loading="lazy" decoding="async" />;
  }

  if (info.kind === "video") {
    if (preview) return <div className="media-link-preview" style={{ aspectRatio: r }}>▶ Video proyek</div>;
    return (
      <video src={info.src} className={className} style={box} controls playsInline preload={autoplay ? "auto" : "metadata"} muted={muted || autoplay} autoPlay={autoplay} loop={autoplay} />
    );
  }

  if (info.kind === "youtube" || info.kind === "embed") {
    if (preview) {
      return <div className="media-link-preview" style={{ aspectRatio: r }}>▶ {info.kind === "embed" ? info.label : "Video proyek"}</div>;
    }
    const embed = new URL(info.embedUrl);
    if (autoplay) {
      if (embed.hostname.includes("youtube")) {
        embed.searchParams.set("autoplay", "1");
        embed.searchParams.set("mute", muted ? "1" : "0");
        embed.searchParams.set("playsinline", "1");
      } else if (embed.hostname.includes("vimeo")) {
        embed.searchParams.set("autoplay", "1");
        embed.searchParams.set("muted", muted ? "1" : "0");
        embed.searchParams.set("loop", "1");
      }
    }
    return (
      <iframe
        src={embed.href}
        title={alt}
        className={className}
        style={{ ...box, border: 0 }}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }

  if (info.kind === "link") {
    return (
      <a className="media-link-preview" style={{ aspectRatio: r }} href={info.href} target="_blank" rel="noopener noreferrer">
        Buka media eksternal ↗
      </a>
    );
  }
  return null;
}
