import { lazy, Suspense } from "react";
import { OfficeHud } from "./hud/OfficeHud";
import "./office.css";
import { SoundToggle } from "./sound/SoundToggle";

// three.js is loaded only when someone opens the office, so the rest of the dashboard stays light.
const OfficeScene = lazy(() => import("./scene/OfficeScene").then((module) => ({ default: module.OfficeScene })));

/** The 3D office: the floor fills the page and the panels float over it. */
export function OfficePage() {
  return (
    <div className="office">
      <Suspense fallback={<div className="office-loading">Opening the floor…</div>}>
        <OfficeScene />
      </Suspense>
      <OfficeHud />
      <SoundToggle />
    </div>
  );
}
