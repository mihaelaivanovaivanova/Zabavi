"use client";

import { useState } from "react";

/**
 * Drag slider that reveals `afterSrc` (e.g. a colored illustration) over
 * `beforeSrc` (its line-art version) as the handle moves. Built on a
 * full-size, invisible `<input type="range">` rather than custom pointer/
 * touch handlers — range inputs already map a click/drag anywhere on their
 * track to a value, including on touch, for free.
 */
export function BeforeAfterSlider({
  beforeSrc,
  beforeAlt,
  afterSrc,
  afterAlt,
  focalX = 50,
  focalY = 50,
  className = "",
}: {
  beforeSrc: string;
  beforeAlt: string;
  afterSrc: string;
  afterAlt: string;
  focalX?: number;
  focalY?: number;
  className?: string;
}) {
  const [percent, setPercent] = useState(50);
  const objectPosition = `${focalX}% ${focalY}%`;

  return (
    <div className={`relative w-full select-none overflow-hidden rounded-2xl ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- admin-uploaded asset, not an optimized remote image */}
      <img
        src={beforeSrc}
        alt={beforeAlt}
        loading="lazy"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition }}
      />
      <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- admin-uploaded asset, not an optimized remote image */}
        <img
          src={afterSrc}
          alt={afterAlt}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition }}
        />
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-paper-50" style={{ left: `${percent}%` }} />
      <div
        className="pointer-events-none absolute top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-paper-50 text-ink-800 shadow-md"
        style={{ left: `${percent}%` }}
        aria-hidden="true"
      >
        ↔
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={percent}
        onChange={(event) => setPercent(Number(event.target.value))}
        aria-label="Плъзни, за да видиш оцветената версия"
        className="absolute inset-0 h-full w-full cursor-ew-resize appearance-none opacity-0"
      />
    </div>
  );
}
