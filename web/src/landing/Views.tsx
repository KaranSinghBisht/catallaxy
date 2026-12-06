import { Link } from "react-router-dom";
import floorShot from "./media/office-floor.jpg";
import terminalShot from "./media/office-terminal.jpg";

const VIEWS = [
  { ui: "terminal", shot: terminalShot, title: "The terminal", text: "Bids, the memo, the checker and every transfer of a job, as a trading screen." },
  { ui: "floor", shot: floorShot, title: "The floor", text: "The same job as an office: minds wake at their desks, bid at the board, and are paid in coins." },
] as const;

/** The office's two views of the same records. Each picture opens the office in that view. */
export function Views({ run }: { readonly run: string }) {
  return (
    <section className="landing-band" aria-labelledby="views-title">
      <div className="landing-band__inner">
        <h2 className="landing-claim" id="views-title">Two ways to watch a job.</h2>
        <div className="landing-views">
          {VIEWS.map((view) => (
            <figure key={view.ui}>
              <Link to={`/${run}/office?ui=${view.ui}`} aria-label={`Open the office in ${view.title.toLowerCase()} view`}>
                <img src={view.shot} alt="" width={1800} height={1013} loading="lazy" decoding="async" />
              </Link>
              <figcaption>
                <strong>{view.title}.</strong> {view.text}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
