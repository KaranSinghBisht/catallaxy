import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { MindId, MindInfo } from "../timeline/types";
import type { FeedEntry, FeedKind } from "./feed";
import { hashscanTxUrl } from "./format";
import { Icon, type IconName } from "./icons";
import { MindChip, OutLink, Panel, PartyChip } from "./Panel";

/**
 * A scrolling log of what happens on the floor, newest at the bottom, following along unless scrolled up.
 * Runs that recorded the minds' thoughts show each asked mind's thought in full, marked with its answer.
 */

const KIND_ICON: Readonly<Record<Exclude<FeedKind, "job" | "step">, IconName>> = {
  thought: "thought",
  bid: "paddle",
  win: "gavel",
  action: "bolt",
  memo: "pen",
  score: "stamp",
  paid: "coin",
  void: "cross",
  rent: "house",
  bankrupt: "box",
  born: "sprout",
};

const PARTY: Partial<Record<FeedKind, string>> = { score: "checker", rent: "house", void: "house" };

export interface MindFeedProps {
  readonly entries: readonly FeedEntry[];
  readonly minds: ReadonlyMap<MindId, MindInfo>;
  readonly network: string;
  readonly selected: MindId | null;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly onSelect: (id: MindId) => void;
}

type EntryProps = { readonly entry: FeedEntry } & Pick<MindFeedProps, "minds" | "network" | "selected" | "onSelect">;

const wave = (entry: FeedEntry): CSSProperties => ({ "--i": Math.min(entry.wave, 16) }) as CSSProperties;

/** A thought in full: who thought it (its ENS name when it has one), its role, and whether it said yes. */
function Thought({ entry, minds, selected, onSelect }: EntryProps) {
  if (entry.mind === null) return null;
  const info = minds.get(entry.mind);
  const said = entry.said ?? "no";
  return (
    <li className={`hud-feed__item hud-feed__item--thought is-${said}`} style={wave(entry)}>
      <span className="hud-feed__icon">
        <Icon name="thought" size={12} />
      </span>
      <div className="hud-thought">
        <div className="hud-thought__who">
          <MindChip id={entry.mind} role={info?.role ?? "unknown"} label={info?.ensName ?? entry.mind} onSelect={onSelect} selected={selected === entry.mind} />
          <span className={`hud-said hud-said--${said}`}>{said === "yes" ? "yes, wants it" : "no"}</span>
        </div>
        <q className="hud-thought__text">{entry.text}</q>
      </div>
    </li>
  );
}

/** For a run named on ENS: a birth line ends with the new name, a bankruptcy with what its record now says. */
function EnsNote({ entry, ensName, onSelect }: { readonly entry: FeedEntry; readonly ensName: string | null; readonly onSelect: (id: MindId) => void }) {
  if (ensName === null || entry.mind === null) return null;
  if (entry.kind === "bankrupt") return <> · its ENS record now reads bankrupt</>;
  if (entry.kind !== "born") return null;
  const mind = entry.mind;
  return (
    <>
      {" · named "}
      <button type="button" className="hud-feed__ens" onClick={() => onSelect(mind)}>
        {ensName}
      </button>
    </>
  );
}

function Entry(props: EntryProps) {
  const { entry, minds, network, selected, onSelect } = props;
  if (entry.kind === "job") return <li className="hud-feed__divider">{entry.text}</li>;
  if (entry.kind === "step") return <li className="hud-feed__step">{entry.text}</li>;
  if (entry.kind === "thought") return <Thought {...props} />;
  const href = entry.transaction === null ? null : hashscanTxUrl(network, entry.transaction);
  const info = entry.mind === null ? undefined : minds.get(entry.mind);
  const role = entry.mind === null ? null : (info?.role ?? "unknown");
  return (
    <li className={`hud-feed__item hud-feed__item--${entry.kind} hud-tone--${entry.tone}`} style={wave(entry)}>
      <span className="hud-feed__icon">
        <Icon name={KIND_ICON[entry.kind]} size={12} />
      </span>
      {entry.mind === null || role === null ? (
        <PartyChip label={PARTY[entry.kind] ?? "house"} />
      ) : (
        <MindChip id={entry.mind} role={role} onSelect={onSelect} selected={selected === entry.mind} bare />
      )}
      <span className="hud-feed__text">
        {entry.text}
        <EnsNote entry={entry} ensName={info?.ensName ?? null} onSelect={onSelect} />
      </span>
      {href === null ? null : <OutLink href={href}>tx</OutLink>}
    </li>
  );
}

export function MindFeed({ entries, minds, network, selected, collapsed, onToggle, onSelect }: MindFeedProps) {
  const list = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  useLayoutEffect(() => {
    const element = list.current;
    if (element !== null && following) element.scrollTop = element.scrollHeight;
  }, [entries, following, collapsed]);
  const onScroll = (): void => {
    const element = list.current;
    if (element !== null) setFollowing(element.scrollHeight - element.scrollTop - element.clientHeight < 32);
  };
  return (
    <Panel id="hud-feed" title="Mind feed" collapsed={collapsed} onToggle={onToggle} className="hud-feed-panel">
      <div ref={list} className="hud-feed" role="region" aria-label="What the minds did, oldest first" tabIndex={0} onScroll={onScroll}>
        {entries.length === 0 ? (
          <p className="hud-empty-line">The run is about to start.</p>
        ) : (
          <ol className="hud-feed__list">
            {entries.map((entry) => (
              <Entry key={entry.key} entry={entry} minds={minds} network={network} selected={selected} onSelect={onSelect} />
            ))}
          </ol>
        )}
      </div>
      {following ? null : (
        <button type="button" className="hud-feed__latest" onClick={() => setFollowing(true)}>
          <Icon name="chevronDown" size={12} /> Latest
        </button>
      )}
    </Panel>
  );
}
