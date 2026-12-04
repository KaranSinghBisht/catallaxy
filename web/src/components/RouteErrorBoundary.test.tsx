import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RouteErrorBoundary } from "./RouteErrorBoundary";

it("shows the route until an error, then renders the error message as text", () => {
  const boundary = new RouteErrorBoundary({ resetKey: "/a", children: <p>Floor</p> });
  expect(renderToStaticMarkup(boundary.render())).toBe("<p>Floor</p>");
  boundary.state = RouteErrorBoundary.getDerivedStateFromError(new Error("<script>broken</script>"));
  const html = renderToStaticMarkup(boundary.render());
  expect(html).toContain('role="alert"');
  expect(html).toContain("This page could not be displayed");
  expect(html).toContain("&lt;script&gt;broken&lt;/script&gt;");
  expect(html).not.toContain("Floor");
});

it("clears the error when the visitor goes to another page, and only then", () => {
  const boundary = new RouteErrorBoundary({ resetKey: "/b", children: <p>Floor</p> });
  const cleared: unknown[] = [];
  boundary.setState = (next: unknown) => void cleared.push(next);
  boundary.state = { message: "broken" };
  boundary.componentDidUpdate({ resetKey: "/b", children: null });
  expect(cleared).toEqual([]);
  boundary.componentDidUpdate({ resetKey: "/a", children: null });
  expect(cleared).toEqual([{ message: null }]);
});
