import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fetchArchetypes } from "./api";
import { Empty, ErrorText, Loading } from "./QueryState";

// Index of every archetype name recorded against a tournament player or a casual
// match, alphabetically. There's no ranking data to sort by - the archetype pages
// themselves hold the records - so this is purely a way in.
export function ArchetypesPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["archetypes"],
    queryFn: fetchArchetypes,
  });

  const names = [...(data ?? [])]
    .map((a) => a.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  return (
    <main className="page">
      <h1>Archetypes</h1>
      <p className="page-subtitle">Every archetype you've recorded in a tournament or a casual match.</p>

      {isLoading && <Loading />}
      {isError && <ErrorText message="Failed to load archetypes." />}

      {data && names.length === 0 && (
        <Empty>No archetypes yet. They appear here once you record one against a player or a match.</Empty>
      )}

      {names.length > 0 && (
        <>
          <p className="result-count">
            {names.length} archetype{names.length === 1 ? "" : "s"}
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>Archetype</th>
              </tr>
            </thead>
            <tbody>
              {names.map((name) => (
                <tr key={name}>
                  <td data-label="Archetype">
                    <Link to={`/archetypes/${encodeURIComponent(name)}`}>{name}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
