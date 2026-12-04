import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Notice } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { mindName, SPIKE_NAMES } from "../../names/ens";
import { looksLikeName, resolveName, type NameResult } from "../../names/resolveName";
import { NameRecord } from "./NameRecord";

type Outcome =
  | { readonly kind: "idle" }
  | { readonly kind: "invalid" }
  | { readonly kind: "reading"; readonly name: string }
  | { readonly kind: "done"; readonly result: NameResult; readonly at: Date };

/** Names worth trying: a few of this run's minds when it was played with ENS, and the spike's two. */
function Examples() {
  const { run, minds } = useRun();
  const parent = run.deployment?.ens?.parent;
  const names = [...(parent === undefined ? [] : minds.slice(0, 3).map((view) => mindName(view.mind.id, parent))), ...SPIKE_NAMES];
  return (
    <p className="muted">
      Try{" "}
      {names.map((name, index) => (
        <span key={name}>
          {index === 0 ? null : ", "}
          <Link className="mono" to={`?name=${encodeURIComponent(name)}`}>
            {name}
          </Link>
        </span>
      ))}
      {parent === undefined ? <> (test names from the ENS spike: this run was played without ENS)</> : null}.
    </p>
  );
}

export function ResolvePage() {
  const [params, setParams] = useSearchParams();
  const asked = (params.get("name") ?? "").trim().toLowerCase();
  const [draft, setDraft] = useState(asked);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  useEffect(() => {
    setDraft(asked);
    if (asked === "") return setOutcome({ kind: "idle" });
    if (!looksLikeName(asked)) return setOutcome({ kind: "invalid" });
    let current = true;
    setOutcome({ kind: "reading", name: asked });
    void resolveName(asked).then((result) => {
      if (current) setOutcome({ kind: "done", result, at: new Date() });
    });
    return () => {
      current = false;
    };
  }, [asked]);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setParams({ name: draft.trim().toLowerCase() });
  };

  return (
    <>
      <div className="page__head">
        <h1>Resolve a name</h1>
        <p className="lede">Every mind has an ENS name. Type one to read its account, role and status live from ENS (Sepolia).</p>
      </div>
      <form className="resolve-form" onSubmit={submit}>
        <label htmlFor="ens-name">ENS name</label>
        <div className="resolve-form__row">
          <input id="ens-name" type="text" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={SPIKE_NAMES[0]} autoComplete="off" spellCheck={false} />
          <button type="submit" className="button button--primary">
            Resolve
          </button>
        </div>
      </form>
      <Examples />
      <div aria-live="polite">
        {outcome.kind === "invalid" ? <Notice kind="problem">That is not shaped like an ENS name. A mind&rsquo;s name has dots, for example {SPIKE_NAMES[0]}.</Notice> : null}
        {outcome.kind === "reading" ? <p className="muted">Reading {outcome.name} from Sepolia&hellip;</p> : null}
        {outcome.kind === "done" ? <NameRecord result={outcome.result} at={outcome.at} /> : null}
      </div>
    </>
  );
}
