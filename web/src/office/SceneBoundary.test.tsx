import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { failureOf, SceneBoundary, SceneNotice } from "./SceneBoundary";

describe("the 3D floor's boundary", () => {
  it("tells a refused WebGL canvas from any other failure", () => {
    expect(failureOf(new Error("Error creating WebGL context."))).toBe("webgl");
    expect(failureOf(new Error("THREE.WebGLRenderer: A WebGL context could not be created"))).toBe("webgl");
    expect(failureOf(new Error("Failed to fetch dynamically imported module"))).toBe("other");
    expect(failureOf("could not get a rendering context")).toBe("webgl");
    expect(failureOf(null)).toBe("other");
  });

  it("turns an error thrown under it into a failure to show, and shows its children until then", () => {
    expect(SceneBoundary.getDerivedStateFromError(new Error("Error creating WebGL context."))).toEqual({ failure: "webgl" });
    expect(SceneBoundary.getDerivedStateFromError(new Error("boom"))).toEqual({ failure: "other" });
    const html = renderToStaticMarkup(
      <SceneBoundary onTerminal={() => undefined}>
        <p>the floor</p>
      </SceneBoundary>,
    );
    expect(html).toBe("<p>the floor</p>");
  });

  it("says what happened in plain words and offers the terminal, without the error's own text", () => {
    const html = renderToStaticMarkup(<SceneNotice failure="webgl" onTerminal={() => undefined} onReload={() => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("The 3D floor could not start");
    expect(html).toContain("WebGL canvas");
    expect(html).toContain("Open the terminal view");
    expect(html).toContain("Reload the page");
    const other = renderToStaticMarkup(<SceneNotice failure="other" onTerminal={() => undefined} onReload={() => undefined} />);
    expect(other).toContain("did not load");
    expect(other).not.toContain("WebGL");
  });
});
