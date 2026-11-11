import type { ReactNode } from "react";
import { Wordmark, ChaosMark } from "@/app/wordmark";

/**
 * The signed-out shell: a two-up broadcast open. The left is the brand
 * statement — the field grid, the oversized condensed headline and a
 * ghosted mark bleeding off the corner; the right holds whatever form the
 * page passes in. On a phone the two stack, brand over form.
 *
 * Shared by /login and /signup so the entrance to the app is one piece.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative grid min-h-dvh grid-rows-[auto_1fr] md:grid-cols-2 md:grid-rows-1">
      <section className="field-grid relative flex flex-col justify-between overflow-hidden border-b border-border px-6 py-8 md:border-r md:border-b-0 md:px-10 md:py-12">
        <ChaosMark
          size={360}
          className="pointer-events-none absolute -right-20 -bottom-24 -z-10 rotate-6 opacity-[0.06] md:opacity-[0.08]"
        />

        <Wordmark markSize={36} className="[&_span]:text-xl" />

        <div className="my-8 md:my-0">
          <span className="eyebrow mb-4">Fantasy football, unfiltered</span>
          <h1 className="font-display text-4xl leading-[0.95] font-bold tracking-tight text-foreground md:text-6xl">
            EVERY STAT
            <br />
            IN THE BOX
            <br />
            SCORE <span className="text-accent text-glow">COUNTS.</span>
          </h1>
          <p className="muted mt-5 max-w-sm text-base">
            Deep box-score scoring, live matchups, and your franchise painted
            in its own colors.
          </p>
        </div>

        <div className="hidden flex-wrap gap-2 md:flex">
          {["Box-score scoring", "Live matchups", "Your colors"].map((t) => (
            <span key={t} className="pill">
              {t}
            </span>
          ))}
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-10 md:px-10">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}
