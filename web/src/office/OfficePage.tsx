import { lazy, Suspense } from "react";
import { OfficeHud } from "./hud/OfficeHud";
import "./office.css";

// three.js is loaded only when someone opens the office, so the rest of the dashboard stays light.
const OfficeScene = lazy(() => import("./scene/OfficeScene").then((module) => ({ default: module.OfficeScene })));

/** The 3D office: the floor fills the page and the panels float over it (the sound switch is in their control bar). */
export function OfficePage() {
  return (
    <div className="office">
      <Suspense fallback={<div className="office-loading">Opening the floor…</div>}>
        <OfficeScene />
      </Suspense>
      <OfficeHud />
    </div>
  );
}
