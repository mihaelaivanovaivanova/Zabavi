"use client";

import { useState } from "react";
import { PlaceholderImage } from "@/components/ui/PlaceholderImage";
import { Section } from "@/components/ui/Section";

export interface LessonSlot {
  title: string;
  /** Bunny Stream iframe embed URL for this lesson. Unset shows a "coming soon" placeholder instead. */
  embedUrl?: string;
  /** Cover photo shown behind the play button. Unset falls back to a plain burgundy box. */
  thumbnail?: { url: string; alt: string };
}

interface LessonAccessQrProps {
  kitName: string;
  slug: string;
  lessons: LessonSlot[];
}

/** `relative z-10` matters here, not just styling: without it this painted
 * below the thumbnail photo's `absolute` overlay (both default to the same
 * z-index:auto stacking layer, where positioned elements always win over
 * plain in-flow content regardless of DOM order), making the icon invisible. */
function PlayIcon() {
  return (
    <span className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full bg-paper-50/90 shadow-md">
      <svg viewBox="0 0 24 24" className="h-6 w-6 translate-x-0.5 fill-burgundy-800" aria-hidden="true">
        <path d="M8 5v14l11-7z" />
      </svg>
    </span>
  );
}

export function LessonAccessQr({ kitName, slug, lessons }: LessonAccessQrProps) {
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const openLesson = lessons.find((lesson) => lesson.title === openTitle && lesson.embedUrl);

  return (
    <Section tone="lavender">
      <div className="mx-auto max-w-sm text-center">
        <h1 className="text-2xl font-semibold text-ink-900">Видео уроци</h1>
        <p className="mt-2 text-ink-700">За комплект „{kitName}“</p>
        <p className="mt-1 text-sm text-ink-700/70">Код: {slug}</p>
      </div>

      <div className="mx-auto mt-10 max-w-2xl">
        {/* The player only mounts once a lesson is picked, so the page stays
            light on a phone instead of loading 4 embedded players upfront. */}
        {openLesson?.embedUrl ? (
          <div className="mb-6 text-center">
            <div className="mx-auto aspect-[9/16] w-full max-w-xs overflow-hidden rounded-2xl bg-ink-900 shadow-sm">
              <iframe
                src={openLesson.embedUrl}
                className="h-full w-full"
                loading="lazy"
                allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                title={openLesson.title}
              />
            </div>
            <button
              type="button"
              onClick={() => setOpenTitle(null)}
              className="mt-2 text-sm text-burgundy-700 underline"
            >
              Затвори плейъра
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-4 sm:gap-6">
          {lessons.map((lesson) => {
            const isPlayable = Boolean(lesson.embedUrl);
            return (
              <div key={lesson.title} className="min-w-0 text-center">
                {isPlayable ? (
                  <button
                    type="button"
                    onClick={() => setOpenTitle(lesson.title)}
                    aria-label={`Пусни ${lesson.title}`}
                    className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-2xl bg-burgundy-800 transition-colors hover:bg-burgundy-700"
                  >
                    {lesson.thumbnail ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element -- static business asset, not an optimized remote image */}
                        <img
                          src={lesson.thumbnail.url}
                          alt={lesson.thumbnail.alt}
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-ink-900/30" aria-hidden="true" />
                      </>
                    ) : null}
                    <PlayIcon />
                  </button>
                ) : (
                  <PlaceholderImage
                    label="Видеото предстои"
                    alt={`${lesson.title} — видеото предстои да бъде добавено`}
                    aspect="portrait"
                  />
                )}
                <p className="mt-2 font-medium text-ink-900">{lesson.title}</p>
                {!isPlayable ? <p className="text-sm text-ink-700/70">Продължителност: предстои</p> : null}
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
