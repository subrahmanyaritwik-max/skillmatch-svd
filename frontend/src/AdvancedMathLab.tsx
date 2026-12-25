import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiUrl } from "./api";

type AnalysisStatus = { matrix_rank: number } | null;
type AdvancedMathData = {
  rank_k_error: { k: number[]; error: number[] };
  manual_svd: {
    manual_singular_values: number[];
    numpy_singular_values: number[];
    maximum_difference: number;
  };
  eigenvalue_check: {
    squared_singular_values: number[];
    eigenvalues: number[];
    differences: number[];
    allclose: boolean;
  };
  rank_null_space: {
    rank: number;
    number_of_words: number;
    dropped_dimensions: number;
    nullity: number;
    explanation: string[];
  };
  ranking_stability: {
    k: number;
    results: { candidate: string; similarity: number; rank: number }[];
  }[];
};

const candidateColors = [
  "#e5755d",
  "#337a74",
  "#61789b",
  "#a67a45",
  "#8a6fa8",
  "#478ca5",
  "#bf6c83",
  "#71894a",
];

async function responseError(response: Response) {
  const body = await response.json().catch(() => null);
  if (typeof body?.detail === "string") return body.detail;
  if (Array.isArray(body?.detail)) {
    return body.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join("; ");
  }
  return "Could not load the advanced math results.";
}

function AdvancedMathLab({
  jobDescription,
  files,
  analysis,
}: {
  jobDescription: string;
  files: File[];
  analysis: AnalysisStatus;
}) {
  const [data, setData] = useState<AdvancedMathData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!analysis || !files.length || !jobDescription.trim()) {
      setData(null);
      setLoading(false);
      setError("");
      return;
    }

    const controller = new AbortController();
    const body = new FormData();
    body.append("job_description", jobDescription);
    files.forEach((file) => body.append("files", file));
    setLoading(true);
    setError("");

    fetch(apiUrl("/api/advanced-math"), { method: "POST", body, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response));
        return (await response.json()) as AdvancedMathData;
      })
      .then((result) => setData(result))
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(caught instanceof Error ? caught.message : "Could not load the advanced math results.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [analysis, files, jobDescription]);

  const stabilityRows = data?.ranking_stability.map(({ k, results }) => ({
    k,
    ...Object.fromEntries(results.map((result) => [result.candidate, result.similarity])),
  })) ?? [];
  const candidates = data?.ranking_stability[0]?.results.map((result) => result.candidate) ?? [];
  const rankRows = candidates.map((candidate) => ({
    candidate,
    ranks: data?.ranking_stability.map(
      ({ results }) => results.find((result) => result.candidate === candidate)?.rank ?? "—",
    ) ?? [],
  }));

  return (
    <section className="panel mt-7 p-5 sm:p-7" aria-labelledby="advanced-math-heading">
      <p className="step-pill">EXTENDED ANALYSIS</p>
      <h2 id="advanced-math-heading" className="mt-2 text-xl font-semibold">Advanced Math Lab</h2>
      {loading && <p className="mt-4 text-sm text-muted" role="status">Computing advanced math results...</p>}
      {error && <p className="error-box mt-4" role="alert">{error}</p>}
      {!analysis && !loading && !error && (
        <p className="mt-4 text-sm text-muted">Analyze a job description and at least one resume to explore these results.</p>
      )}
      {analysis && !loading && !error && !data && (
        <p className="mt-4 text-sm text-muted">Advanced math results are not available yet.</p>
      )}
      {data && (
        <div className="mt-5 space-y-3">
          <details className="rounded-xl border border-ink/10 p-4 dark:border-white/10">
            <summary className="cursor-pointer font-semibold">1. Rank-k approximation error</summary>
            <p className="mt-3 text-xs text-muted dark:text-slate-300">The error at k = rank is close to zero because the retained components reconstruct the matrix up to numerical precision.</p>
            <div className="mt-4 h-64 rounded-xl border border-ink/10 bg-white/70 p-3 dark:border-white/10 dark:bg-[#101b2c]/60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.rank_k_error.k.map((k, index) => ({ k, error: data.rank_k_error.error[index] }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(119,131,151,.22)" />
                  <XAxis dataKey="k" type="number" domain={[1, "dataMax"]} allowDecimals={false} />
                  <YAxis />
                  <Tooltip />
                  <Line dataKey="error" stroke="#e5755d" strokeWidth={2} dot />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </details>
          <details className="rounded-xl border border-ink/10 p-4 dark:border-white/10">
            <summary className="cursor-pointer font-semibold">2. Manual SVD</summary>
            <div className="matrix-wrap mt-3">
              <table className="matrix-table">
                <thead><tr><th scope="col">Component</th><th scope="col">Manual σ</th><th scope="col">NumPy σ</th></tr></thead>
                <tbody>
                  {data.manual_svd.manual_singular_values.map((value, index) => (
                    <tr key={index}><th scope="row">{index + 1}</th><td>{value.toPrecision(6)}</td><td>{data.manual_svd.numpy_singular_values[index]?.toPrecision(6) ?? "—"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted">Maximum difference: {data.manual_svd.maximum_difference.toExponential(3)}</p>
          </details>
          <details className="rounded-xl border border-ink/10 p-4 dark:border-white/10">
            <summary className="cursor-pointer font-semibold">3. Eigenvalue check</summary>
            <div className="matrix-wrap mt-3">
              <table className="matrix-table">
                <thead><tr><th scope="col">Component</th><th scope="col">σ²</th><th scope="col">Eigenvalue</th><th scope="col">Difference</th></tr></thead>
                <tbody>
                  {data.eigenvalue_check.squared_singular_values.map((value, index) => (
                    <tr key={index}><th scope="row">{index + 1}</th><td>{value.toPrecision(6)}</td><td>{data.eigenvalue_check.eigenvalues[index]?.toPrecision(6)}</td><td>{data.eigenvalue_check.differences[index]?.toExponential(2)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={`mt-3 text-sm font-semibold ${data.eigenvalue_check.allclose ? "text-emerald-700 dark:text-emerald-400" : "text-coral"}`}>
              {data.eigenvalue_check.allclose ? "The values are numerically close." : "The values differ beyond the numerical tolerance."}
            </p>
          </details>
          <details className="rounded-xl border border-ink/10 p-4 dark:border-white/10">
            <summary className="cursor-pointer font-semibold">4. Rank and null space</summary>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-muted">Rank</dt><dd className="font-semibold">{data.rank_null_space.rank}</dd></div>
              <div><dt className="text-muted">Words</dt><dd className="font-semibold">{data.rank_null_space.number_of_words}</dd></div>
              <div><dt className="text-muted">Dropped dimensions</dt><dd className="font-semibold">{data.rank_null_space.dropped_dimensions}</dd></div>
              <div><dt className="text-muted">Nullity</dt><dd className="font-semibold">{data.rank_null_space.nullity}</dd></div>
            </dl>
            {data.rank_null_space.explanation.map((line) => <p key={line} className="mt-3 text-sm leading-6 text-muted dark:text-slate-300">{line}</p>)}
          </details>
          <details className="rounded-xl border border-ink/10 p-4 dark:border-white/10">
            <summary className="cursor-pointer font-semibold">5. Ranking stability</summary>
            <div className="matrix-wrap mt-3">
              <table className="matrix-table">
                <thead><tr><th scope="col">Resume</th>{data.ranking_stability.map(({ k }) => <th scope="col" key={k}>k={k}</th>)}</tr></thead>
                <tbody>
                  {rankRows.map(({ candidate, ranks }) => (
                    <tr key={candidate}><th scope="row">{candidate}</th>{ranks.map((rank, index) => <td key={index}>{rank}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-sm font-semibold">Cosine score by k</p>
            <div className="mt-2 h-64 rounded-xl border border-ink/10 bg-white/70 p-3 dark:border-white/10 dark:bg-[#101b2c]/60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stabilityRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(119,131,151,.22)" />
                  <XAxis dataKey="k" type="number" domain={[1, "dataMax"]} allowDecimals={false} />
                  <YAxis />
                  <Tooltip />
                  {candidates.map((candidate, index) => (
                    <Line key={candidate} dataKey={candidate} name={candidate} stroke={candidateColors[index % candidateColors.length]} strokeWidth={2} dot />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}

export default AdvancedMathLab;
