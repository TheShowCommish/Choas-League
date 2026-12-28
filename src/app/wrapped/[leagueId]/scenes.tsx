"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The scene player: a full-viewport, scroll-snapped story.
 *
 * It owns only the behaviour -- the scroll container, the "reveal when it
 * comes into view" observer, and the progress rail. The scenes themselves
 * are server-rendered children (ui.tsx), so all the content ships in the
 * HTML and this stays a thin shell.
 */
export function Scenes({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const scenes = Array.from(root.querySelectorAll<HTMLElement>(".scene"));
    setCount(scenes.length);

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("in");
          const idx = scenes.indexOf(e.target as HTMLElement);
          if (idx >= 0) setActive(idx);
        }
      },
      // Fire when a scene crosses the middle of the screen. A visible-fraction
      // threshold can never be met by a scene much taller than the phone, which
      // would leave it blank forever.
      { root, rootMargin: "-49% 0px -49% 0px", threshold: 0 },
    );
    scenes.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  const go = (i: number) => {
    const root = scrollRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>(".scene")[i]?.scrollIntoView({
      behavior: "smooth",
    });
  };

  return (
    <div ref={scrollRef} className="wrap-scroll">
      {children}
      {count > 1 && (
        <nav className="rail" aria-label="Jump to scene">
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Scene ${i + 1}`}
              aria-current={i === active}
              onClick={() => go(i)}
            />
          ))}
        </nav>
      )}
    </div>
  );
}
