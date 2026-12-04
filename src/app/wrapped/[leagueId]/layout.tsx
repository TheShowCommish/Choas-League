import "./wrapped.css";

/**
 * The recap lives outside the league chrome -- no header, no nav, no team
 * theme wash. Just the full-bleed story.
 */
export default function WrappedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="wrap">{children}</div>;
}
