"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The scene player: a full-viewport, scroll-snapped story.
 *
 * It owns only behaviour: the scroll container, the reveal, the progress rail,
 * and the promise that a scene always fits the screen it is on. Content is
 * server-rendered and visible by default; it only dims and slides
 * for its entrance, so a scene can never be left blank.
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
    root.classList.add("is-live");

    // Reveal early, and never undo it.
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) e.target.classList.add("in");
      },
      { root, rootMargin: "0px 0px -12% 0px" },
    );
    // The rail follows whichever scene crosses the middle of the screen.
    const middle = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(scenes.indexOf(e.target as HTMLElement));
      },
      { root, rootMargin: "-49% 0px -49% 0px" },
    );
    scenes.forEach((s) => {
      reveal.observe(s);
      middle.observe(s);
    });

    // Scenes are laid out for a modern phone. On a shorter screen, scale the
    // scene down to fit rather than making anyone scroll inside it.
    const fit = () => {
      for (const s of scenes) {
        const body = s.querySelector<HTMLElement>(".scene-body");
        if (!body) continue;
        body.style.removeProperty("zoom");
        const css = getComputedStyle(s);
        const room = root.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
        const h = body.offsetHeight;
        if (h > room) body.style.setProperty("zoom", String(Math.max(0.5, Math.floor((room / h) * 100) / 100)));
      }
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => {
      reveal.disconnect();
      middle.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  const go = (i: number) =>
    scrollRef.current?.querySelectorAll<HTMLElement>(".scene")[i]?.scrollIntoView({ behavior: "smooth" });

  return (
    <div ref={scrollRef} className="wrap-scroll">
      {children}
      {count > 1 && (
        <nav className="rail" aria-label="Jump to scene">
          {Array.from({ length: count }, (_, i) => (
            <button key={i} type="button" aria-label={`Scene ${i + 1}`} aria-current={i === active} onClick={() => go(i)} />
          ))}
        </nav>
      )}
    </div>
  );
}
