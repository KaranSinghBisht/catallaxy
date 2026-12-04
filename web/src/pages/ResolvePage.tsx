import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Notice } from "../components/common";
import { useRun } from "../context/RunContext";
import { looksLikeName, resolveName, type NameResult } from "../names/resolveName";

type Outcome = { readonly kind: "idle" } | { readonly kind: "invalid" } | { readonly kind: "failed"; readonly message: string } | { readonly kind: "done"; readonly result: NameResult };

function OutcomeView({ outcome, run }: { readonly outcome: Outcome; readonly run: string }) {
  if (outcome.kind === "invalid") return <Notice kind="problem">That is not shaped like an ENS name. A name has dots, for example powers-3.example.eth.</Notice>;
  if (outcome.kind === "failed") return <Notice kind="problem" title="The lookup failed">{outcome.message}</Notice>;
  if (outcome.kind !== "done") return null;
  const { result } = outcome;
  if (result.status === "not-connected") {
    return (
      <Notice title="The ENS registry is not connected yet">
        <p>
          <span className="mono">{result.name}</span> was not looked up. Nothing is guessed here: no account, role or status is shown for a name this page has not read from the registry.
        </p>
        <p>
          Until the registry is connected, the account of every mind is on its page under <Link to={`/${run}/minds`}>Minds</Link>, taken from the run&rsquo;s published registry file.
        </p>
      </Notice>
    );
  }
  if (result.status === "not-found") return <Notice title="No such name">{result.name} is not in the registry.</Notice>;
  return (
    <div className="card">
      <dl className="facts">
        <div>
          <dt>Name</dt>
          <dd className="mono">{result.record.name}</dd>
        </div>
        <div>
          <dt>Account</dt>
          <dd className="mono">{result.record.account}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{result.record.role}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{result.record.status}</dd>
        </div>
      </dl>
    </div>
  );
}

export function ResolvePage() {
  const { run } = useRun();
  const [name, setName] = useState("");
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!looksLikeName(name)) {
      setOutcome({ kind: "invalid" });
      return;
    }
    resolveName(name).then(
      (result) => setOutcome({ kind: "done", result }),
      (error: unknown) => setOutcome({ kind: "failed", message: error instanceof Error ? error.message : "The lookup failed." }),
    );
  };

  return (
    <>
      <div className="page__head">
        <h1>Resolve a name</h1>
        <p className="lede">Once the ENS registry is connected, you can look up a mind’s name to see its account, role and status.</p>
      </div>
      <form className="resolve-form" onSubmit={submit}>
        <label htmlFor="ens-name">ENS name</label>
        <div className="resolve-form__row">
          <input id="ens-name" type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="powers-3.example.eth" autoComplete="off" spellCheck={false} />
          <button type="submit" className="button button--primary">
            Resolve
          </button>
        </div>
      </form>
      <div aria-live="polite">
        <OutcomeView outcome={outcome} run={run.name} />
      </div>
    </>
  );
}
