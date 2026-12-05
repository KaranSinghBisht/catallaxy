import { describe, expect, it } from "vitest";
import { nextView, searchWithView, viewFrom, viewInAddress, VIEWS, type OfficeView } from "./view";

describe("which look the office shows", () => {
  it("takes the address's ui option first, from the hash's query or the real one", () => {
    expect(viewFrom("#/run-3/office?ui=terminal&job=36&play", "", "floor")).toBe("terminal");
    expect(viewFrom("#/run-3/office?ui=floor", "", "terminal")).toBe("floor");
    expect(viewFrom("#/run-3/office", "?ui=terminal", null)).toBe("terminal");
  });

  it("then the stored choice, then the floor", () => {
    expect(viewFrom("#/run-3/office?job=36", "", "terminal")).toBe("terminal");
    expect(viewFrom("#/run-3/office", "", null)).toBe("floor");
  });

  it("ignores a look that does not exist, in the address or in storage", () => {
    expect(viewFrom("#/run-3/office?ui=hologram", "", "terminal")).toBe("terminal");
    expect(viewFrom("#/run-3/office", "", "hologram")).toBe("floor");
    expect(viewInAddress("#/run-3/office?ui=", "")).toBeNull();
  });

  it("leaves the camera's own option alone: view=balcony is not a look", () => {
    expect(viewInAddress("#/run-3/office?view=balcony", "")).toBeNull();
    expect(viewFrom("#/run-3/office?view=balcony&ui=terminal", "", null)).toBe("terminal");
  });
});

describe("switching looks", () => {
  it("cycles through every look and comes back round", () => {
    let view: OfficeView = VIEWS[0].id;
    const seen = VIEWS.map(() => {
      const shown = view;
      view = nextView(view);
      return shown;
    });
    expect(seen).toEqual(VIEWS.map((option) => option.id));
    expect(view).toBe(VIEWS[0].id);
  });

  it("rewrites the address's ui option, keeping the rest, and adds none where there was none", () => {
    expect(searchWithView("?ui=terminal&job=36&play", "floor")).toBe("?ui=floor&job=36&play");
    expect(searchWithView("?job=36&ui=floor", "terminal")).toBe("?job=36&ui=terminal");
    expect(searchWithView("?job=36&play", "terminal")).toBe("?job=36&play");
    expect(searchWithView("", "terminal")).toBe("");
  });
});
