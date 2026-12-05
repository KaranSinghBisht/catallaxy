import type { CSSProperties, ReactNode } from "react";
import { colorOf } from "../pits";
import type { MindId } from "../timeline/types";
import { Icon } from "./icons";

/** The pieces every panel shares: the glass card that folds to its header, and a mind's coloured chip. */

interface PanelProps {
  readonly id: string;
  readonly title: string;
  /** Shown at the right of the header, before the fold button. */
  readonly meta?: ReactNode;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Panel({ id, title, meta, collapsed, onToggle, className, children }: PanelProps) {
  return (
    <section className={`hud-panel${className === undefined ? "" : ` ${className}`}`} aria-labelledby={`${id}-title`} data-collapsed={collapsed}>
      <header className="hud-panel__head">
        <h2 id={`${id}-title`} className="hud-panel__title">
          {title}
        </h2>
        {meta === undefined ? null : <div className="hud-panel__meta">{meta}</div>}
        <button
          type="button"
          className="hud-iconbtn"
          aria-expanded={!collapsed}
          aria-controls={`${id}-body`}
          aria-label={collapsed ? `Show the ${title.toLowerCase()}` : `Fold the ${title.toLowerCase()}`}
          onClick={onToggle}
        >
          <Icon name={collapsed ? "chevronDown" : "chevronUp"} />
        </button>
      </header>
      <div className="hud-panel__fold">
        <div id={`${id}-body`} className="hud-panel__body" inert={collapsed}>
          {children}
        </div>
      </div>
    </section>
  );
}

/** A CSS custom property for a role's colour, so chips, bars and lines share one value. */
export const roleStyle = (role: string): CSSProperties => ({ "--role": colorOf(role) }) as CSSProperties;

interface ChipProps {
  readonly id: MindId;
  readonly role: string;
  readonly onSelect: (id: MindId) => void;
  /** Leave the role out where space is short. */
  readonly bare?: boolean;
  readonly selected?: boolean;
  /** Shown in place of the ID, such as the mind's ENS name. */
  readonly label?: string;
}

/** A mind as a button: its role colour, ID (or name) and role. Pressing it opens its dossier. */
export function MindChip({ id, role, onSelect, bare = false, selected = false, label }: ChipProps) {
  return (
    <button
      type="button"
      className="hud-chip"
      style={roleStyle(role)}
      aria-pressed={selected}
      onClick={() => onSelect(id)}
      title={`${label ?? id} · ${role}: open its dossier`}
    >
      <span className="hud-chip__dot" aria-hidden="true" />
      <span className="hud-chip__id">{label ?? id}</span>
      {bare ? null : <span className="hud-chip__role">{role}</span>}
    </button>
  );
}

/** A party that is not a mind (the house, the checker), shaped like a chip but not a button. */
export function PartyChip({ label }: { readonly label: string }) {
  return (
    <span className="hud-chip hud-chip--party">
      <span className="hud-chip__dot" aria-hidden="true" />
      <span className="hud-chip__id">{label}</span>
    </span>
  );
}

/** An external link that says where it goes for screen readers. */
export function OutLink({ href, children, site = "HashScan" }: { readonly href: string | null; readonly children: ReactNode; readonly site?: string }) {
  if (href === null) return null;
  return (
    <a className="hud-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <Icon name="external" size={12} />
      <span className="visually-hidden"> (opens {site} in a new tab)</span>
    </a>
  );
}
