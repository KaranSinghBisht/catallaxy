import { Outlet, useLocation, useParams } from "react-router-dom";
import { Notice } from "../components/common";
import { SessionStrip } from "../components/SessionStrip";
import { Shell } from "../components/Shell";
import { RunProvider } from "../context/RunContext";
import { dataBase, loadRun } from "../data/loadRun";
import { isScripted, SCRIPTED_LABEL } from "../data/results";
import { RUN_NAME } from "../data/schemas";
import { useAsync } from "../hooks/useAsync";

/** Loads the run named in the URL and frames its pages. */
export function RunLayout() {
  const { run: name = "" } = useParams();
  // The office fills the window and carries the run's figures in its own panels.
  const inOffice = /\/office\/?$/.test(useLocation().pathname);
  const valid = RUN_NAME.test(name);
  const loaded = useAsync(`run:${name}`, () => (valid ? loadRun(name, { base: dataBase() }) : Promise.reject(new Error(`"${name}" is not a run name.`))));

  if (loaded.status === "loading") {
    return (
      <Shell run={valid ? name : null}>
        <p role="status">Loading run {name}&hellip;</p>
      </Shell>
    );
  }
  if (loaded.status === "error") {
    return (
      <Shell run={null}>
        <Notice kind="problem" title={`Run ${name} could not be loaded`}>
          <p>{loaded.message}</p>
        </Notice>
      </Shell>
    );
  }
  const run = loaded.value;
  return (
    <Shell run={run.name} strip={inOffice ? undefined : <SessionStrip run={run} />}>
      <RunProvider run={run}>
        {isScripted(run) ? <Notice kind="scripted">{SCRIPTED_LABEL}</Notice> : null}
        {run.problems.length > 0 ? (
          <Notice kind="problem" title="Some files of this run could not be read. The rest is shown.">
            <ul>
              {run.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        <Outlet />
      </RunProvider>
    </Shell>
  );
}
