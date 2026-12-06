/** Where the front page sends a reader who wants more than the page. */
export const REPO_URL = "https://github.com/KaranSinghBisht/catallaxy";
export const FILM_URL = "https://ethglobal.com/showcase/catallaxy-t73eb";
export const PAPER_URL = "https://arxiv.org/abs/2606.02859";
export const ARCHIVE_URL = "https://archive.org/details/big_board";

/** The page's sections, in order: the header's links scroll to them. */
export const SECTIONS = [
  { id: "how", label: "How it works" },
  { id: "job", label: "One real job" },
  { id: "hedera", label: "On Hedera" },
  { id: "names", label: "Names" },
  { id: "runs", label: "Runs" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

/**
 * Scrolls to a section. The site's routes live in the URL hash, so a plain "#how" link would be read as a
 * route; the header uses buttons that call this instead.
 */
export function scrollToSection(id: SectionId): void {
  const target = document.getElementById(id);
  if (target === null) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  target.focus({ preventScroll: true });
}
