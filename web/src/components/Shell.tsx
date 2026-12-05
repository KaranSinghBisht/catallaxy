import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { Mark } from "./Mark";

/** The frame around every page: skip link, header with the run's tabs, the run's strip of figures, footer. */

const TABS = [
  { to: "office", label: "Office" },
  { to: "floor", label: "Records" },
  { to: "minds", label: "Minds" },
  { to: "tree", label: "Family tree" },
  { to: "results", label: "Results" },
  { to: "resolve", label: "Resolve a name" },
  { to: "replay", label: "Replay" },
] as const;

export function Shell({ run, strip, children }: { readonly run: string | null; readonly strip?: ReactNode; readonly children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <header className="site-header">
        <div className="site-header__inner">
          <Link to="/" className="brand">
            <Mark className="brand__mark" />
            Catallaxy
            {run === null ? null : <span className="brand__run">{run}</span>}
          </Link>
          {run === null ? null : (
            <nav className="nav" aria-label="Sections">
              {TABS.map((tab) => (
                <NavLink key={tab.to} to={`/${run}/${tab.to}`}>
                  {tab.label}
                </NavLink>
              ))}
            </nav>
          )}
        </div>
      </header>
      {strip}
      <main id="main" className="page" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-footer">
        <div className="site-footer__inner">
          <p>
            An implementation of the paper &ldquo;Economy of Minds&rdquo; (NeurIPS 2026, arXiv 2606.02859) on Hedera: an investment desk with no manager.
          </p>
          <p>This page has no server, keeps no data and has no analytics. It reads the published trace files and the public Hedera mirror node.</p>
        </div>
      </footer>
    </>
  );
}
