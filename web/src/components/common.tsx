import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useRun } from "../context/RunContext";
import { formatHbar } from "../lib/format";

/** Small pieces used on every page. Everything shown here arrives as text, never as markup. */

export function Notice({ kind, title, children }: { readonly kind?: "scripted" | "problem" | "todo"; readonly title?: string; readonly children?: ReactNode }) {
  const role = kind === "problem" ? "alert" : "note";
  return (
    <div className={`notice${kind === undefined ? "" : ` notice--${kind}`}`} role={role}>
      {title === undefined ? null : <strong>{title}</strong>}
      {children}
    </div>
  );
}

/** A link that opens another site in a new tab; `site` names it for screen readers (HashScan by default). */
export function ExternalLink({ href, children, site = "HashScan" }: { readonly href: string | null; readonly children: ReactNode; readonly site?: string }) {
  if (href === null) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="visually-hidden"> (opens {site} in a new tab)</span>
    </a>
  );
}

/** A mind named by its ID, with its role, linking to its page. "house" is the treasury. */
export function MindTag({ id, role }: { readonly id: string; readonly role?: string | null }) {
  const { run, roleOf } = useRun();
  if (id === "house") return <span className="mono">house</span>;
  const known = role ?? roleOf(id);
  return (
    <Link to={`/${run.name}/minds/${encodeURIComponent(id)}`} className="mono">
      {id}
      {known === null ? "" : ` ${known}`}
    </Link>
  );
}

export function Amount({ tinybars, signed = false }: { readonly tinybars: number; readonly signed?: boolean }) {
  const tone = signed ? (tinybars > 0 ? "gain" : tinybars < 0 ? "lossy" : "") : "";
  return (
    <span className={`mono ${tone}`}>
      {formatHbar(tinybars, { sign: signed })}
      <span className="muted"> HBAR</span>
    </span>
  );
}

export function EmptyState({ children }: { readonly children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** A table that scrolls sideways on a narrow screen and can be reached by keyboard. */
export function TableScroll({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="scroll-x" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
