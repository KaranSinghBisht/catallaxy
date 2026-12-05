import { useLayoutEffect, useRef } from "react";
import type { EvidenceView, MemoView, MindId } from "../timeline/types";
import { formatScore } from "../../lib/format";
import { decisionTone, hashscanTxUrl, passed } from "./format";
import { Icon } from "./icons";
import { MindChip, OutLink, roleStyle } from "./Panel";

/** The job ticket's sections: what the tools found, the reporter's memo, and the checker's stamp. */

interface EvidenceListProps {
  readonly items: readonly EvidenceView[];
  readonly network: string;
  readonly onSelect: (id: MindId) => void;
}

export function EvidenceList({ items, network, onSelect }: EvidenceListProps) {
  if (items.length === 0) return <p className="hud-empty-line">Nothing on the board yet.</p>;
  return (
    <ol className="hud-evidence">
      {items.map((item, index) => {
        const href = item.transaction === null ? null : hashscanTxUrl(network, item.transaction);
        return (
          <li key={`${index}-${item.mind}`} className={`hud-ev${item.ok ? "" : " hud-ev--failed"}`} style={roleStyle(item.role)}>
            <div className="hud-ev__head">
              <MindChip id={item.mind} role={item.role} onSelect={onSelect} />
              <span className={`hud-ev__status hud-ev__status--${item.ok ? "ok" : "failed"}`}>
                <Icon name={item.ok ? "check" : "cross"} size={12} />
                {item.ok ? "ok" : "failed"}
              </span>
              {href === null ? null : <OutLink href={href}>HashScan</OutLink>}
            </div>
            <p className="hud-ev__summary" title={item.summary}>
              {item.summary}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

interface MemoBlockProps {
  readonly memo: MemoView;
  readonly role: string;
  /** Characters typed so far. */
  readonly shown: number;
  readonly onSelect: (id: MindId) => void;
}

/** The memo as it is typed: the text first, then the decision stamps on once the last word is down. */
export function MemoBlock({ memo, role, shown, onSelect }: MemoBlockProps) {
  const box = useRef<HTMLParagraphElement>(null);
  const typing = shown < memo.text.length;
  useLayoutEffect(() => {
    const element = box.current;
    if (element !== null && typing) element.scrollTop = element.scrollHeight;
  }, [shown, typing]);
  return (
    <div className="hud-memo" style={roleStyle(role)}>
      <div className="hud-memo__head">
        <MindChip id={memo.author} role={role} onSelect={onSelect} />
        {typing ? (
          <span className="hud-memo__writing">
            <Icon name="pen" size={12} /> writing
          </span>
        ) : (
          <span className={`hud-decision hud-decision--${decisionTone(memo.decision)}`}>{memo.decision}</span>
        )}
      </div>
      <p ref={box} className="hud-memo__text" aria-busy={typing}>
        {memo.text.slice(0, shown)}
        {typing ? <span className="hud-caret" aria-hidden="true" /> : null}
      </p>
    </div>
  );
}

interface ScoreStampProps {
  readonly scoreBp: number;
  readonly notes: readonly string[];
  readonly isVoid: boolean;
}

const RING = 2 * Math.PI * 22;

/** The checker's verdict: a ring filled to the score, pass or fail, and its notes. */
export function ScoreStamp({ scoreBp, notes, isVoid }: ScoreStampProps) {
  const tone = passed(scoreBp) ? "pass" : "fail";
  const filled = Math.max(0, Math.min(1, scoreBp / 10_000));
  return (
    <div className={`hud-stamp hud-stamp--${tone}`}>
      <svg className="hud-stamp__ring" viewBox="0 0 56 56" role="img" aria-label={`Score ${formatScore(scoreBp)} of 1.00`}>
        <circle cx="28" cy="28" r="22" className="hud-stamp__track" />
        <circle cx="28" cy="28" r="22" className="hud-stamp__fill" strokeDasharray={`${(RING * filled).toFixed(2)} ${RING.toFixed(2)}`} transform="rotate(-90 28 28)" />
        <text x="28" y="32.5" textAnchor="middle" className="hud-stamp__value">
          {formatScore(scoreBp)}
        </text>
      </svg>
      <div className="hud-stamp__body">
        <p className="hud-stamp__verdict">
          {tone === "pass" ? "Passed" : "Failed"}
          {isVoid ? <span className="hud-stamp__void">void</span> : null}
        </p>
        <ul className="hud-stamp__notes">
          {notes.slice(0, 3).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
