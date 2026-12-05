import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { dataBase, loadIndex } from "../../data/loadRun";
import { useAsync } from "../../hooks/useAsync";
import { accountUrl, formatHbar } from "../../lib/format";
import { lifeLines } from "../hud/Dossier";
import { birthReason, methodText, middle } from "../hud/format";
import { latestNamed } from "../hud/RunPicker";
import { birthOf, childrenOf, mindActions, type MindAction } from "../hud/stats";
import { useEnsName, type EnsState } from "../hud/useEns";
import { ROLE_TOOL } from "../pits";
import type { MindId, MindInfo, Seconds, Timeline } from "../timeline/types";
import { sparkPoints } from "./blotterRows";
import { mindLine } from "./chart";
import { amt, stamp } from "./format";
import type { MindRecord } from "./mind";
import { Delta, MindRef, TxLink, type Select } from "./parts";
import { TapeRows } from "./Tape";

/**
 * Pane 6, a mind's page, in the tape's place while a mind is selected: who it is and where it came from,
 * its Hedera account, its ENS name with the records read live from Sepolia, its ERC-8004 entry, its wealth
 * over its life, the steps it won and every payment it made or received.
 */

function Fact({ term, children }: { readonly term: string; readonly children: ReactNode }) {
  return (
    <div className="term-facts__row">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** A link out to HashScan, the only other site the terminal links to. */
function OutLink({ href, children }: { readonly href: string; readonly children: ReactNode }) {
  return (
    <a className="term-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span aria-hidden="true">↗</span>
      <span className="visually-hidden"> (opens HashScan in a new tab)</span>
    </a>
  );
}

function Identity({ timeline, mind, onSelect }: { readonly timeline: Timeline; readonly mind: MindInfo; readonly onSelect: Select }) {
  const birth = birthOf(timeline, mind.id);
  const bornJob = birth === null ? undefined : timeline.jobs[birth.jobIndex];
  const kids = childrenOf(timeline, mind.id);
  const account = mind.account === null ? null : accountUrl(timeline.network, mind.account);
  return (
    <dl className="term-facts">
      <Fact term="ROLE">
        {mind.role} <span className="term-dim">· {ROLE_TOOL[mind.role] ?? "uses its tool"}</span>
      </Fact>
      <Fact term="GENERATION">
        {mind.generation} <span className="term-dim">· {methodText(mind.method)}</span>
      </Fact>
      <Fact term="PARENT">{mind.parent === null ? <span className="term-dim">none</span> : <MindRef id={mind.parent} onSelect={onSelect} />}</Fact>
      <Fact term="BORN">
        {birth === null || bornJob === undefined ? (
          <span className="term-dim">a founder, at the start</span>
        ) : (
          `after job ${bornJob.index + 1} (${bornJob.id}), ${birthReason(birth.reason)}`
        )}
      </Fact>
      <Fact term={`CHILDREN ${kids.length}`}>
        {kids.length === 0 ? <span className="term-dim">none</span> : kids.map((kid) => <MindRef key={kid} id={kid} onSelect={onSelect} />)}
      </Fact>
      <Fact term="HEDERA">
        {mind.account === null ? (
          <span className="term-dim">not in the run&rsquo;s registry</span>
        ) : account === null ? (
          mind.account
        ) : (
          <OutLink href={account}>{mind.account}</OutLink>
        )}
      </Fact>
      <Fact term="ERC-8004">{mind.agentId === null ? <span className="term-dim">none: only survivors get one</span> : `agent ${mind.agentId}`}</Fact>
    </dl>
  );
}

function EnsRecords({ state, onRetry }: { readonly state: EnsState; readonly onRetry: () => void }) {
  if (state.status === "none") return null;
  if (state.status === "loading") {
    return (
      <p className="term-quiet" role="status">
        READING ITS RECORDS LIVE FROM ENS ON SEPOLIA…
      </p>
    );
  }
  const { result, at } = state;
  if (result.status === "unreachable") {
    return (
      <p className="term-down" role="alert">
        ENS could not be reached: {result.reason}{" "}
        <button type="button" className="term-btn" onClick={onRetry}>
          RETRY
        </button>
      </p>
    );
  }
  if (result.status === "not-found") return <p className="term-quiet">No records under this name yet.</p>;
  if (result.status === "not-a-mind") return <p className="term-quiet">Its records do not describe a mind: {result.reason}.</p>;
  const record = result.record;
  const account = accountUrl(record.network, record.account);
  return (
    <>
      <dl className="term-facts term-facts--ens">
        <Fact term="status">
          <span className={record.status === "alive" ? "term-up" : "term-down"}>{record.status}</span>
        </Fact>
        <Fact term="account">{account === null ? record.account : <OutLink href={account}>{record.account}</OutLink>}</Fact>
        <Fact term="generation">{record.generation ?? "–"}</Fact>
        <Fact term="last bid">{record.bid === null ? "none" : `${formatHbar(record.bid)} HBAR`}</Fact>
        <Fact term="parent">{record.parent ?? "none"}</Fact>
        <Fact term="strategy hash">{record.genomeHash === null ? "–" : <span title={record.genomeHash}>{middle(record.genomeHash, 8, 6)}</span>}</Fact>
        {record.evmAddress === null ? null : (
          <Fact term="address">
            <span title={record.evmAddress}>{middle(record.evmAddress)}</span>
          </Fact>
        )}
      </dl>
      <p className="term-dim">READ LIVE THROUGH THE UNIVERSAL RESOLVER AT {at.toLocaleTimeString()}</p>
    </>
  );
}

/** The mind's name and live records; for a run without names, a pointer to the latest run that has them. */
function Ens({ timeline, mind }: { readonly timeline: Timeline; readonly mind: MindInfo }) {
  const { state, retry } = useEnsName(mind.ensName);
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  const namedRun = index.status === "ready" ? latestNamed(index.value) : null;
  if (mind.ensName === null) {
    return (
      <section className="term-section" aria-label="ENS name">
        <h3 className="term-label">ENS</h3>
        <p className="term-quiet">
          Not named on ENS: this run was played without names.{" "}
          {namedRun === null || namedRun === timeline.run ? null : (
            <Link className="term-link" to={`/${encodeURIComponent(namedRun)}/office?ui=terminal`}>
              {namedRun}&rsquo;s minds are.
            </Link>
          )}
        </p>
      </section>
    );
  }
  return (
    <section className="term-section" aria-label="ENS name">
      <h3 className="term-label">ENS · SEPOLIA</h3>
      <p className="term-ens__name">
        <span className="term-white">{mind.ensName}</span>{" "}
        <Link className="term-link" to={`/${encodeURIComponent(timeline.run)}/resolve?name=${encodeURIComponent(mind.ensName)}`}>
          resolve
        </Link>
      </p>
      <EnsRecords state={state} onRetry={retry} />
    </section>
  );
}

const WEALTH = { width: 300, height: 36 };

function Wealth({
  timeline,
  mind,
  record,
  wealth,
}: {
  readonly timeline: Timeline;
  readonly mind: MindInfo;
  readonly record: MindRecord;
  readonly wealth: number | null;
}) {
  const born = mind.bornAfterJob ?? -1;
  const values = mindLine(timeline, mind.id)
    .filter((point) => point.x > born)
    .map((point) => point.y);
  const { ledger } = record;
  // What it began with: a founder's starting wealth, or the seed it was born with. With the rest it sums to its wealth.
  const founded = timeline.startingWealth[mind.id] ?? 0;
  const start = founded + ledger.seed;
  return (
    <section className="term-section" aria-label="Wealth">
      <h3 className="term-label">
        WEALTH <span className="term-white">{wealth === null ? "–" : amt(wealth)}</span> <span className="term-dim">HBAR NOW · ITS WHOLE LIFE BELOW</span>
      </h3>
      {values.length < 2 ? null : (
        <svg
          className="term-spark term-spark--wide"
          viewBox={`0 0 ${WEALTH.width} ${WEALTH.height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="Its wealth after each job it lived through"
        >
          <polyline points={sparkPoints(values, WEALTH.width, WEALTH.height)} />
        </svg>
      )}
      <dl className="term-facts term-facts--figures">
        <Fact term="START">
          <Delta value={start} />
        </Fact>
        <Fact term="REWARDS">
          <Delta value={ledger.rewards} />
        </Fact>
        <Fact term="BIDS IN">
          <Delta value={ledger.bidsIn} />
        </Fact>
        <Fact term="BIDS OUT">
          <Delta value={-ledger.bidsOut} />
        </Fact>
        <Fact term="RENT">
          <Delta value={-ledger.rent} />
        </Fact>
        <Fact term="SUM">
          <Delta value={founded + ledger.net} />
        </Fact>
      </dl>
    </section>
  );
}

function Steps({ actions, network, onJump }: { readonly actions: readonly MindAction[]; readonly network: string; readonly onJump: (t: Seconds) => void }) {
  if (actions.length === 0) return <p className="term-quiet">It has not won a step.</p>;
  return (
    <ol className="term-log">
      {actions.map((action) => (
        <li key={`${action.jobId}-${action.step}`} className={action.ok ? "" : "is-failed"}>
          <button type="button" className="term-jump" onClick={() => onJump(action.at)} title="Go to this step">
            {stamp(action.at)} {action.jobId} S{action.step}
          </button>{" "}
          <span className={action.ok ? "term-up" : "term-down"}>{action.ok ? "OK" : "FAIL"}</span> <span className="term-log__text">{action.summary}</span>{" "}
          <TxLink network={network} id={action.transaction} />
        </li>
      ))}
    </ol>
  );
}

export interface MindPageProps {
  readonly timeline: Timeline;
  readonly mind: MindInfo;
  readonly jobIndex: number;
  /** Its wealth at this instant, or null when it is not on the floor. */
  readonly wealth: number | null;
  readonly record: MindRecord;
  readonly onSelect: (id: MindId) => void;
  readonly onClose: () => void;
  readonly onJump: (t: Seconds) => void;
}

export function MindPage({ timeline, mind, jobIndex, wealth, record, onSelect, onClose, onJump }: MindPageProps) {
  const life = lifeLines(timeline, mind, jobIndex);
  const actions = mindActions(timeline, mind.id);
  return (
    <section className="term-pane term-mind" aria-labelledby="term-mind-title">
      <header className="term-pane__head">
        <h2 id="term-mind-title" className="term-pane__tag">
          <span className="term-pane__n">6</span> MIND {mind.id} {mind.role.toUpperCase()}
        </h2>
        <button type="button" className="term-btn" onClick={onClose} aria-keyshortcuts="Escape" title="Back to the tape (Esc)">
          CLOSE
        </button>
      </header>
      <div className="term-scroll term-mind__body">
        <p className="term-mind__life">
          <span className={life.lived ? "term-flag term-flag--up" : "term-flag term-flag--down"}>{life.fate.toUpperCase()}</span>{" "}
          <span className="term-dim">{life.now}</span>
        </p>
        <Identity timeline={timeline} mind={mind} onSelect={onSelect} />
        <Ens timeline={timeline} mind={mind} />
        <Wealth timeline={timeline} mind={mind} record={record} wealth={wealth} />
        <section className="term-section" aria-label="Steps it won">
          <h3 className="term-label">
            STEPS WON {record.stepsWon}/{actions.length}{" "}
            <span className="term-dim">
              · {record.stepsFailed} FAILED · MEMOS {record.memos} · JOBS PAID {record.jobsPaid}
            </span>
          </h3>
          <Steps actions={actions} network={timeline.network} onJump={onJump} />
        </section>
        <section className="term-section" aria-label="Its payments">
          <h3 className="term-label">ITS TAPE {record.tape.length}</h3>
          <TapeRows rows={record.tape} network={timeline.network} onSelect={onSelect} empty="Nothing paid to it or by it yet." />
        </section>
        <section className="term-section" aria-label="Strategy">
          <h3 className="term-label">STRATEGY</h3>
          <pre className="term-genome" tabIndex={0}>
            {mind.genome}
          </pre>
        </section>
        <Link className="term-link" to={`/${encodeURIComponent(timeline.run)}/minds/${encodeURIComponent(mind.id)}`}>
          OPEN ITS FULL RECORD
        </Link>
      </div>
    </section>
  );
}
