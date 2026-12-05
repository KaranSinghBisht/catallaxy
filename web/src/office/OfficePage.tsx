import { lazy, Suspense, useEffect } from "react";
import { OfficeHud } from "./hud/OfficeHud";
import { useRunTimeline } from "./hud/useHud";
import { endWatching } from "./hud/watchStore";
import "./office.css";
import { SceneBoundary } from "./SceneBoundary";
import { useFrameClock } from "./useFrameClock";
import { useOfficeView } from "./useOfficeView";
import { useAddressOptions, useOpening } from "./useOpening";

// three.js is loaded only when someone opens the floor, so the rest of the dashboard and the terminal stay light.
const OfficeScene = lazy(() => import("./scene/OfficeScene").then((module) => ({ default: module.OfficeScene })));
const Terminal = lazy(() => import("./terminal/Terminal").then((module) => ({ default: module.Terminal })));

/**
 * The floor: the 3D room fills the page and the panels float over it (the sound switch is in their control
 * bar). The room has its own boundary, so if it cannot start the panels stay and the terminal is offered.
 */
function Floor({ onTerminal }: { readonly onTerminal: () => void }) {
  return (
    <>
      <SceneBoundary onTerminal={onTerminal}>
        <Suspense fallback={<div className="office-loading">Opening the floor…</div>}>
          <OfficeScene />
        </Suspense>
      </SceneBoundary>
      <OfficeHud />
    </>
  );
}

/**
 * The office, in the look the viewer chose (./view.ts). The page owns what outlasts a look: the run on the
 * clock, the address's opening options, the clock's frames while no canvas supplies them, and the end of a
 * watch when the office is left. So a switch in the middle of a replay changes the picture and nothing else.
 */
export function OfficePage() {
  const { view, setView } = useOfficeView();
  const timeline = useRunTimeline();
  const options = useAddressOptions();
  useOpening(options.fixture ? null : timeline, options);
  useFrameClock();
  useEffect(() => endWatching, []);
  return (
    <div className="office" data-view={view}>
      {view === "terminal" ? (
        <Suspense fallback={<div className="office-loading">Opening the terminal…</div>}>
          <Terminal />
        </Suspense>
      ) : (
        <Floor onTerminal={() => setView("terminal")} />
      )}
    </div>
  );
}
