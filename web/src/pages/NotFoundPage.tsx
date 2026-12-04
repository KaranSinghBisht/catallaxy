import { Link } from "react-router-dom";
import { EmptyState } from "../components/common";

export function NotFoundPage() {
  return (
    <EmptyState>
      <p>There is no page here.</p>
      <p>
        <Link to="/">Back to the list of runs</Link>
      </p>
    </EmptyState>
  );
}
