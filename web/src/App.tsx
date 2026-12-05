import type { ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import { Shell } from "./components/Shell";
import { HomePage } from "./pages/HomePage";
import { ReplayPage } from "./pages/ReplayPage";
import { ResolvePage } from "./pages/resolve/ResolvePage";
import { RunLayout } from "./pages/RunLayout";
import { NotFoundPage } from "./pages/NotFoundPage";
import { FloorPage } from "./pages/floor/FloorPage";
import { OfficePage } from "./office/OfficePage";
import { MindPage } from "./pages/minds/MindPage";
import { MindsPage } from "./pages/minds/MindsPage";
import { ResultsPage } from "./pages/results/ResultsPage";
import { TreePage } from "./pages/tree/TreePage";

/** A page that fails to render shows its error; going to another page clears it. */
function Guarded({ children }: { readonly children: ReactNode }) {
  return <RouteErrorBoundary resetKey={useLocation().pathname}>{children}</RouteErrorBoundary>;
}

/** Routes use the URL hash, so any static file host serves them without rewrite rules. */
export function App() {
  return (
    <HashRouter>
      <Guarded>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/:run" element={<RunLayout />}>
            <Route index element={<Navigate to="office" replace />} />
            <Route path="floor" element={<FloorPage />} />
            <Route path="floor/:jobId" element={<FloorPage />} />
            <Route path="office" element={<OfficePage />} />
            <Route path="minds" element={<MindsPage />} />
            <Route path="minds/:mindId" element={<MindPage />} />
            <Route path="tree" element={<TreePage />} />
            <Route path="results" element={<ResultsPage />} />
            <Route path="resolve" element={<ResolvePage />} />
            <Route path="replay" element={<ReplayPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route
            path="*"
            element={
              <Shell run={null}>
                <NotFoundPage />
              </Shell>
            }
          />
        </Routes>
      </Guarded>
    </HashRouter>
  );
}
