import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  FileText,
  FlaskConical,
  Grid2X2,
  House,
  Moon,
  Plus,
  ScatterChart as ScatterIcon,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AdvancedMathLab from "./AdvancedMathLab";
import { apiUrl } from "./api";

type Candidate = {
  candidate: string;
  similarity: number;
  matched_skills: string[];
  missing_skills: string[];
  contributors: { term: string; contribution: number }[];
};

type Analysis = {
  k: number;
  matrix_rank: number;
  terms: string[];
  documents: string[];
  term_document_matrix: number[][];
  singular_values: number[];
  candidates: Candidate[];
  rankings_by_k: { k: number; ranking: { candidate: string; similarity: number }[] }[];
  galaxy: { name: string; x: number; y: number; kind: "job" | "candidate" }[];
};

type Mode = "recruiter" | "student";
type ResultView = "overview" | "math" | "galaxy";

async function responseError(response: Response) {
  const body = await response.json().catch(() => null);
  if (typeof body?.detail === "string") return body.detail;
  if (Array.isArray(body?.detail)) {
    return body.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join("; ");
  }
  return "Something went wrong. Please try again.";
}

function App() {
  const [mode, setMode] = useState<Mode>("recruiter");
  const [jobDescription, setJobDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [resultView, setResultView] = useState<ResultView>("overview");
  const [selectedK, setSelectedK] = useState(1);
  const [matrixPage, setMatrixPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [activeCandidate, setActiveCandidate] = useState("Candidate A");
  const [simSkill, setSimSkill] = useState("");
  const [simulation, setSimulation] = useState<{ before: number; after: number; change: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const homeSection = useRef<HTMLElement>(null);
  const requestVersion = useRef(0);

  const updateFiles = (selected: FileList | File[]) => {
    const accepted = Array.from(selected).filter((file) => /\.(pdf|txt)$/i.test(file.name));
    if (accepted.length !== selected.length) {
      setError("Only PDF and TXT resumes are supported.");
    } else {
      setError("");
    }
    setFiles((current) => {
      if (mode === "student") return accepted.slice(0, 1);

      const merged = [...current];
      const seen = new Set(current.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
      for (const file of accepted) {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (!seen.has(key)) {
          merged.push(file);
          seen.add(key);
        }
      }
      return merged;
    });
    setAnalysis(null);
    setSimulation(null);
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) updateFiles(event.target.files);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer.files.length) updateFiles(event.dataTransfer.files);
  };

  const runAnalysis = async (event?: FormEvent) => {
    event?.preventDefault();
    setError("");
    setAnalysis(null);
    setSimulation(null);
    if (!jobDescription.trim() || !files.length) {
      setError("Add a job description and at least one resume to continue.");
      return;
    }

    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const body = new FormData();
      body.append("job_description", jobDescription);
      files.forEach((file) => body.append(mode === "student" ? "file" : "files", file));
      const response = await fetch(mode === "student" ? apiUrl("/api/student") : apiUrl("/api/analyze"), {
        method: "POST",
        body,
      });
      if (version !== requestVersion.current) return;
      if (!response.ok) throw new Error(await responseError(response));
      const result = (await response.json()) as Analysis;
      if (version !== requestVersion.current) return;
      setAnalysis(result);
      setSelectedK(result.k);
      setMatrixPage(0);
      setActiveCandidate(result.candidates[0]?.candidate ?? "Candidate A");
    } catch (caught) {
      if (version === requestVersion.current) {
        setError(caught instanceof Error ? caught.message : "Could not analyze these files.");
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  const loadSamples = async () => {
    const version = ++requestVersion.current;
    setError("");
    setLoading(true);
    try {
      const response = await fetch(apiUrl("/api/samples"));
      if (version !== requestVersion.current) return;
      if (!response.ok) throw new Error(await responseError(response));
      const samples = (await response.json()) as { job_description: string; resumes: string[] };
      if (version !== requestVersion.current) return;
      setJobDescription(samples.job_description);
      const sampleFiles = samples.resumes.map(
        (text, index) => new File([text], `fictional-resume-${String(index + 1).padStart(2, "0")}.txt`, { type: "text/plain" }),
      );
      setFiles(sampleFiles);
      setMode("recruiter");
      setSimulation(null);
      const body = new FormData();
      body.append("job_description", samples.job_description);
      sampleFiles.forEach((file) => body.append("files", file));
      const result = await fetch(apiUrl("/api/analyze"), { method: "POST", body });
      if (version !== requestVersion.current) return;
      if (!result.ok) throw new Error(await responseError(result));
      const data = (await result.json()) as Analysis;
      if (version !== requestVersion.current) return;
      setAnalysis(data);
      setSelectedK(data.k);
      setMatrixPage(0);
      setActiveCandidate(data.candidates[0]?.candidate ?? "Candidate A");
    } catch (caught) {
      if (version === requestVersion.current) {
        setError(caught instanceof Error ? caught.message : "Could not load the fictional sample set.");
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  const selectedCandidate =
    analysis?.candidates.find((candidate) => candidate.candidate === activeCandidate) ?? analysis?.candidates[0];
  const displayedRanking = analysis?.rankings_by_k.find((item) => item.k === selectedK)?.ranking ?? [];
  const activeRanking = displayedRanking.find((item) => item.candidate === activeCandidate);
  const sortedTerms = analysis
    ? analysis.terms
        .map((term, index) => ({
          term,
          values: analysis.term_document_matrix[index] ?? [],
          magnitude: (analysis.term_document_matrix[index] ?? []).reduce((total, value) => total + value, 0),
        }))
        .sort((left, right) => right.magnitude - left.magnitude)
    : [];
  const matrixPageSize = 30;
  const visibleTerms = sortedTerms.slice(matrixPage * matrixPageSize, (matrixPage + 1) * matrixPageSize);

  const runSimulation = async () => {
    if (!analysis || !simSkill.trim()) return;
    const version = ++requestVersion.current;
    setError("");
    setSimulation(null);
    setLoading(true);
    try {
      const body = new FormData();
      body.append("job_description", jobDescription);
      files.forEach((file) => body.append("files", file));
      body.append("candidate_index", String(Math.max(0, analysis.documents.indexOf(activeCandidate) - 1)));
      body.append("skill", simSkill);
      body.append("k", String(selectedK));
      const response = await fetch(apiUrl("/api/what-if"), { method: "POST", body });
      if (version !== requestVersion.current) return;
      if (!response.ok) throw new Error(await responseError(response));
      const result = (await response.json()) as { before: number; after: number; change: number };
      if (version !== requestVersion.current) return;
      setSimulation(result);
    } catch (caught) {
      if (version === requestVersion.current) {
        setError(caught instanceof Error ? caught.message : "Could not simulate that skill.");
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  const commitSelectedK = async () => {
    if (!analysis || selectedK === analysis.k) return;
    const version = ++requestVersion.current;
    setError("");
    setLoading(true);
    try {
      const body = new FormData();
      body.append("job_description", jobDescription);
      files.forEach((file) => body.append(mode === "student" ? "file" : "files", file));
      body.append("k", String(selectedK));
      const response = await fetch(mode === "student" ? apiUrl("/api/student") : apiUrl("/api/analyze"), {
        method: "POST",
        body,
      });
      if (version !== requestVersion.current) return;
      if (!response.ok) throw new Error(await responseError(response));
      const result = (await response.json()) as Analysis;
      if (version !== requestVersion.current) return;
      setAnalysis(result);
      setSimulation(null);
    } catch (caught) {
      if (version === requestVersion.current) {
        setError(caught instanceof Error ? caught.message : "Could not update the SVD projection.");
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  const changeMode = (nextMode: Mode) => {
    setMode(nextMode);
    setAnalysis(null);
    setSimulation(null);
    if (nextMode === "student" && files.length > 1) setFiles(files.slice(0, 1));
  };

  const toggleTheme = () => {
    setDarkMode((current) => {
      document.documentElement.classList.toggle("dark", !current);
      return !current;
    });
  };

  const goHome = () => {
    requestVersion.current += 1;
    setMode("recruiter");
    setJobDescription("");
    setFiles([]);
    setAnalysis(null);
    setResultView("overview");
    setSelectedK(1);
    setMatrixPage(0);
    setLoading(false);
    setError("");
    setActiveCandidate("Candidate A");
    setSimSkill("");
    setSimulation(null);
    if (fileInput.current) fileInput.current.value = "";
    homeSection.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen bg-paper text-ink transition-colors dark:bg-[#101b2c] dark:text-[#f3f1ec]">
      <header className="sticky top-0 z-30 border-b border-ink/10 bg-white/90 backdrop-blur dark:border-white/10 dark:bg-[#17253b]/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <button type="button" className="flex items-center gap-3 text-left" onClick={goHome} aria-label="SkillMatch home">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink text-coral">
              <Sparkles size={20} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-lg font-bold tracking-tight">skillmatch</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                See the math behind the match
              </span>
            </span>
          </button>
          <div className="flex items-center gap-2 sm:gap-4">
            <button type="button" className="secondary-button gap-1.5 px-2.5 py-2 text-xs" onClick={goHome} aria-label="Go to home">
              <House size={15} /> <span className="hidden sm:inline">Home</span>
            </button>
            <div className="mode-toggle" aria-label="Choose analysis mode">
              <button
                type="button"
                onClick={() => changeMode("recruiter")}
                aria-pressed={mode === "recruiter"}
                className={mode === "recruiter" ? "mode-active" : "mode-inactive"}
              >
                Recruiter
              </button>
              <button
                type="button"
                onClick={() => changeMode("student")}
                aria-pressed={mode === "student"}
                className={mode === "student" ? "mode-active" : "mode-inactive"}
              >
                Student
              </button>
            </div>
            <button type="button" className="icon-button" onClick={toggleTheme} aria-label={`Switch to ${darkMode ? "light" : "dark"} theme`}>
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
        <section ref={homeSection} className="scroll-mt-24 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="eyebrow"><span className="h-2 w-2 rounded-full bg-coral" /> RESUME ↔ ROLE</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {mode === "recruiter" ? "Find the signal in every resume." : "See where your skills connect."}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted dark:text-slate-300">
              Compare the language of a role and a resume using TF-IDF and Singular Value Decomposition.
              Clear scores, visible math, no black box.
            </p>
          </div>
          <button type="button" className="secondary-button w-fit" onClick={loadSamples} disabled={loading}>
            <Sparkles size={16} /> Try 8 fictional resumes <ArrowRight size={15} />
          </button>
        </section>

        <section className="mt-10 grid gap-6 lg:grid-cols-[0.88fr_1.12fr]">
          <form onSubmit={runAnalysis} className="panel p-5 sm:p-7">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Set up your comparison</h2>
              <span className="step-pill">01 / INPUT</span>
            </div>
            <label htmlFor="job-description" className="field-label mt-7">
              Job description
            </label>
            <textarea
              id="job-description"
              className="text-area mt-2"
              placeholder="Paste the role, responsibilities, and skills you are looking for..."
              value={jobDescription}
              onChange={(event) => {
                setJobDescription(event.target.value);
                setAnalysis(null);
              }}
              rows={7}
              required
            />
            <div className="mt-6 flex items-end justify-between gap-4">
              <div>
                <p className="field-label">{mode === "student" ? "Your resume" : "Candidate resumes"}</p>
                <p className="mt-1 text-xs text-muted">PDF or TXT · 5 MB/file · 20 files and 20 MB total</p>
              </div>
              {files.length > 0 && <span className="text-xs font-semibold text-ink/70 dark:text-slate-300">{files.length} selected</span>}
            </div>
            <div
              className="dropzone mt-3"
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
              onClick={() => fileInput.current?.click()}
              role="button"
              tabIndex={0}
              aria-label="Choose or drop PDF and TXT resumes"
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  fileInput.current?.click();
                }
              }}
            >
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                multiple={mode === "recruiter"}
                className="sr-only"
                onChange={onFileChange}
                aria-label="Upload resumes"
              />
              <span className="upload-icon"><Upload size={19} /></span>
              <span className="mt-3 text-sm font-semibold">Drop files here or <span className="text-coral">browse</span></span>
              <span className="mt-1 text-xs text-muted">
                {mode === "student" ? "One resume" : "Select multiple or add more in another selection"} · Files stay in memory
              </span>
            </div>
            {files.length > 0 && (
              <ul className="mt-3 space-y-2" aria-label="Selected resume files">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="file-row">
                    <FileText size={16} className="shrink-0 text-coral" />
                    <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                    <span className="shrink-0 text-xs text-muted">{Math.max(1, Math.ceil(file.size / 1024))} KB</span>
                    <button
                      type="button"
                      className="remove-file"
                      aria-label={`Remove ${file.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        const nextFiles = files.filter((_, fileIndex) => fileIndex !== index);
                        setFiles(nextFiles);
                        setAnalysis(null);
                      }}
                    >
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && (
              <div role="alert" className="error-box mt-4">
                <X size={16} /> <span>{error}</span>
              </div>
            )}
            <button type="submit" className="primary-button mt-5 w-full" disabled={loading}>
              {loading ? <span className="spinner" /> : <Sparkles size={17} />}
              {loading ? "Analyzing text..." : mode === "student" ? "Analyze my resume" : "Compare resumes"}
              {!loading && <ArrowRight size={17} className="ml-auto" />}
            </button>
            <p className="mt-3 text-center text-[11px] leading-5 text-muted">
              Contact details are stripped before analysis. Nothing is stored.
            </p>
          </form>

          <section aria-live="polite" aria-busy={loading} className="panel min-h-[530px] overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink/10 px-5 py-5 dark:border-white/10 sm:px-7">
              <div>
                <p className="step-pill">02 / RESULTS</p>
                <h2 className="mt-2 text-xl font-semibold">{analysis ? "Match overview" : "Your results appear here"}</h2>
              </div>
              {analysis && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className="rounded-full bg-coral/10 px-3 py-1 text-xs font-semibold text-coral">rank = {analysis.matrix_rank}</span>
                  <button
                    type="button"
                    className="secondary-button px-3 py-2 text-xs"
                    onClick={goHome}
                  >
                    <ArrowLeft size={15} /> Back to Home
                  </button>
                </div>
              )}
            </div>
            {!analysis ? (
              <div className="grid min-h-[420px] place-items-center px-8 py-12 text-center">
                <div className="max-w-sm">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-ink/5 text-ink/60 dark:bg-white/5 dark:text-slate-300">
                    <ArrowDown size={22} />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold">Start with the text</h3>
                  <p className="mt-2 text-sm leading-6 text-muted dark:text-slate-300">
                    Add a role and resume files to create a ranked comparison. Try the fictional sample set to explore the dashboard.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex gap-1 overflow-x-auto border-b border-ink/10 px-4 pt-3 dark:border-white/10 sm:px-6" role="tablist" aria-label="Analysis views">
                  <ResultTab active={resultView === "overview"} onClick={() => setResultView("overview")} icon={<BarChart3 size={15} />}>Overview</ResultTab>
                  <ResultTab active={resultView === "math"} onClick={() => setResultView("math")} icon={<FlaskConical size={15} />}>Math Lab</ResultTab>
                  <ResultTab active={resultView === "galaxy"} onClick={() => setResultView("galaxy")} icon={<ScatterIcon size={15} />}>Skill Galaxy</ResultTab>
                </div>
                {resultView === "overview" && <div className="p-5 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{analysis.candidates.length} {analysis.candidates.length === 1 ? "candidate" : "candidates"} analyzed</p>
                    <p className="mt-1 text-xs text-muted">Ranked by cosine similarity in SVD space</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
                    Private, in-memory processing
                  </div>
                </div>
                <div className="mt-5 space-y-2">
                  {displayedRanking.map((ranked, index) => {
                    const candidate = analysis.candidates.find((item) => item.candidate === ranked.candidate);
                    if (!candidate) return null;
                    return (
                    <button
                      type="button"
                      key={candidate.candidate}
                      onClick={() => setActiveCandidate(candidate.candidate)}
                      aria-pressed={activeCandidate === candidate.candidate}
                      className={`candidate-card ${activeCandidate === candidate.candidate ? "candidate-selected" : ""}`}
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-paper text-xs font-bold dark:bg-[#26364d]">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block text-sm font-semibold">{candidate.candidate}</span>
                        <span className="mt-1 block truncate text-xs text-muted">
                          {candidate.matched_skills.slice(0, 3).join(" · ") || "No listed skills found"}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-lg font-semibold tabular-nums">{(ranked.similarity * 100).toFixed(1)}%</span>
                        <span className="text-[10px] uppercase tracking-wider text-muted">cosine</span>
                      </span>
                    </button>
                    );
                  })}
                </div>
                {selectedCandidate && (
                  <div className="mt-6 rounded-xl bg-paper/80 p-4 dark:bg-[#1b2b42] sm:p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="step-pill">SCORE EXPLANATION</p>
                        <h3 className="mt-1 font-semibold">{selectedCandidate.candidate}</h3>
                      </div>
                      <span className="text-sm font-bold text-coral">{((activeRanking?.similarity ?? selectedCandidate.similarity) * 100).toFixed(1)}%</span>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-muted dark:text-slate-300">
                      Terms below contribute positively to the projected cosine score at                       k = {selectedK}.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {selectedCandidate.contributors.length ? selectedCandidate.contributors.map((item) => (
                        <span key={item.term} className="term-chip">
                          {item.term} <span className="text-emerald-700 dark:text-emerald-400">+{item.contribution.toFixed(3)}</span>
                        </span>
                      )) : <span className="text-xs text-muted">No positive term contributions at this k.</span>}
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <SkillList label="Matched skills" values={selectedCandidate.matched_skills} matched />
                      <SkillList label="Missing skills" values={selectedCandidate.missing_skills} />
                    </div>
                    <div className="mt-5 border-t border-ink/10 pt-4 dark:border-white/10">
                      <label htmlFor="what-if-skill" className="field-label">What if this skill were added?</label>
                      <div className="mt-2 flex gap-2">
                        <input
                          id="what-if-skill"
                          className="text-input"
                          placeholder="e.g. SQL"
                          value={simSkill}
                          onChange={(event) => {
                            setSimSkill(event.target.value);
                            setSimulation(null);
                          }}
                        />
                        <button type="button" className="simulate-button" onClick={runSimulation} disabled={loading || !simSkill.trim()}>
                          <Plus size={16} /> Simulate
                        </button>
                      </div>
                      <p className="mt-2 text-[11px] text-muted">Only add skills you genuinely have. This is a hypothetical text edit, not a recommendation to misrepresent experience.</p>
                      {simulation && (
                        <p className="mt-3 flex items-center gap-2 text-sm font-semibold" aria-live="polite">
                          <Check size={16} className="text-emerald-600 dark:text-emerald-400" />
                          {(simulation.before * 100).toFixed(1)}% <ArrowRight size={14} /> {(simulation.after * 100).toFixed(1)}%
                          <span className={simulation.change >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-coral"}>
                            ({simulation.change >= 0 ? "+" : ""}{(simulation.change * 100).toFixed(1)} pts)
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                )}
                <div className="mt-5 flex gap-3 rounded-xl border border-ink/10 px-4 py-3 dark:border-white/10">
                  <ShieldCheck size={17} className="mt-0.5 shrink-0 text-coral" />
                  <p className="text-xs leading-5 text-muted dark:text-slate-300">
                    Scores measure text similarity, not ability, potential, or candidate quality. Use them as one signal—not a hiring decision.
                  </p>
                </div>
                </div>}
                {resultView === "math" && (
                  <div className="space-y-6 p-5 sm:p-7">
                    <section className="math-callout">
                      <p className="step-pill">THE LINEAR ALGEBRA</p>
                      <p className="mt-3 font-mono text-sm leading-7">
                        X = UΣVᵀ <span className="text-muted">→</span> Zₖ = XVₖ = UₖΣₖ
                        <br />
                        cosine(job, resume) = (zⱼ · zᵣ) / (‖zⱼ‖ ‖zᵣ‖)
                      </p>
                      <p className="mt-2 text-xs leading-5 text-muted dark:text-slate-300">
                        X is the TF–IDF document-by-term matrix. The display below is Xᵀ (terms × documents).
                        The selected k never exceeds the numerical rank ({analysis.matrix_rank}).
                      </p>
                    </section>
                    <section>
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 className="font-semibold">Retained dimensions</h3>
                          <p className="mt-1 text-xs text-muted">Adjust k to see the rankings update across the truncated SVD spaces.</p>
                        </div>
                        <output htmlFor="k-slider" className="rounded-lg bg-coral/10 px-3 py-1.5 font-mono text-sm font-bold text-coral">
                          k = {selectedK} / {analysis.matrix_rank}
                        </output>
                      </div>
                      <input
                        id="k-slider"
                        type="range"
                        min={1}
                        max={analysis.matrix_rank}
                        value={selectedK}
                        onChange={(event) => {
                          const nextK = Number(event.target.value);
                          setSelectedK(nextK);
                          setSimulation(null);
                        }}
                        onPointerUp={commitSelectedK}
                        onKeyUp={commitSelectedK}
                        className="mt-4 w-full accent-[#e5755d]"
                        aria-label="Number of singular components to retain"
                      />
                      <div className="flex justify-between text-[10px] text-muted"><span>1 component</span><span>Full numerical rank</span></div>
                    </section>
                    <section>
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h3 className="font-semibold">Singular values</h3>
                        <span className="text-xs text-muted">σ₁ ≥ σ₂ ≥ ... ≥ σᵣ</span>
                      </div>
                      <div className="h-56 w-full rounded-xl border border-ink/10 bg-white/70 p-3 dark:border-white/10 dark:bg-[#101b2c]/60">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analysis.singular_values.map((value, index) => ({ component: `σ${index + 1}`, value }))}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(119,131,151,.22)" vertical={false} />
                            <XAxis dataKey="component" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={34} />
                            <Tooltip formatter={(value) => Number(value).toFixed(4)} />
                            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                              {analysis.singular_values.map((_, index) => <Cell key={index} fill={index < selectedK ? "#e5755d" : "#c8ced6"} />)}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                    <section>
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h3 className="font-semibold">Term–document matrix, Xᵀ</h3>
                        <span className="text-xs text-muted">{analysis.terms.length} terms · sorted by total TF–IDF weight</span>
                      </div>
                      <div className="matrix-wrap">
                        <table className="matrix-table">
                          <thead>
                            <tr><th scope="col">Term</th>{analysis.documents.map((document) => <th scope="col" key={document}>{document}</th>)}</tr>
                          </thead>
                          <tbody>
                            {visibleTerms.map(({ term, values }) => (
                              <tr key={term}>
                                <th scope="row">{term}</th>
                                {analysis.documents.map((document, column) => {
                                  const value = values[column] ?? 0;
                                  return <td key={`${term}-${document}`} className={value > 0 ? "matrix-nonzero" : ""}>{value.toFixed(2)}</td>;
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted">
                        <span>
                          Showing {sortedTerms.length ? matrixPage * matrixPageSize + 1 : 0}–
                          {Math.min((matrixPage + 1) * matrixPageSize, sortedTerms.length)} of {sortedTerms.length}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="page-button"
                            disabled={matrixPage === 0}
                            onClick={() => setMatrixPage((page) => Math.max(0, page - 1))}
                          >
                            Previous
                          </button>
                          <button
                            type="button"
                            className="page-button"
                            disabled={(matrixPage + 1) * matrixPageSize >= sortedTerms.length}
                            onClick={() => setMatrixPage((page) => page + 1)}
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    </section>
                    <section>
                      <h3 className="font-semibold">Ranking at selected k</h3>
                      <ol className="mt-3 space-y-2">
                        {displayedRanking.map((item, index) => (
                          <li key={item.candidate} className="flex items-center gap-3 rounded-lg bg-paper/70 px-3 py-2 text-sm dark:bg-white/[0.04]">
                            <span className="w-6 font-mono text-xs text-muted">{index + 1}</span>
                            <span className="flex-1 font-medium">{item.candidate}</span>
                            <span className="font-semibold tabular-nums">{(item.similarity * 100).toFixed(1)}%</span>
                          </li>
                        ))}
                      </ol>
                    </section>
                  </div>
                )}
                {resultView === "galaxy" && (
                  <div className="p-5 sm:p-7">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="step-pill">LOW-DIMENSIONAL PROJECTION</p>
                        <h3 className="mt-2 text-lg font-semibold">Skill Galaxy</h3>
                        <p className="mt-1 max-w-lg text-xs leading-5 text-muted dark:text-slate-300">
                          Each point is a document projected onto the first two right-singular directions. Nearby points share more of this low-rank text structure.
                        </p>
                      </div>
                      <div className="flex gap-3 text-xs text-muted">
                        <span className="flex items-center gap-1.5"><i className="legend-dot bg-coral" /> Job</span>
                        <span className="flex items-center gap-1.5"><i className="legend-dot bg-ink dark:bg-slate-300" /> Resumes</span>
                      </div>
                    </div>
                    <div className="mt-5 h-[340px] w-full rounded-xl border border-ink/10 bg-white/70 p-2 dark:border-white/10 dark:bg-[#101b2c]/60 sm:h-[420px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <ScatterChart margin={{ top: 24, right: 24, bottom: 20, left: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(119,131,151,.22)" />
                          <XAxis type="number" dataKey="x" name="Component 1" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: "Component 1", position: "insideBottom", offset: -10, fontSize: 11 }} />
                          <YAxis type="number" dataKey="y" name="Component 2" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={38} label={{ value: "Component 2", angle: -90, position: "insideLeft", fontSize: 11 }} />
                          <Tooltip
                            cursor={{ strokeDasharray: "3 3" }}
                            content={({ active, payload }) => {
                              const point = payload?.[0]?.payload as Analysis["galaxy"][number] | undefined;
                              return active && point ? (
                                <div className="rounded-lg border border-ink/10 bg-white px-3 py-2 text-xs shadow-lg dark:border-white/10 dark:bg-[#17253b]">
                                  <p className="font-semibold">{point.name}</p>
                                  <p className="mt-1 text-muted">({point.x.toFixed(3)}, {point.y.toFixed(3)})</p>
                                </div>
                              ) : null;
                            }}
                          />
                          <Scatter name="Job description" data={analysis.galaxy.filter((point) => point.kind === "job")} fill="#e5755d" shape="star" />
                          <Scatter name="Resumes" data={analysis.galaxy.filter((point) => point.kind === "candidate")} fill="#17253b">
                            {analysis.galaxy.filter((point) => point.kind === "candidate").map((point) => (
                              <Cell key={point.name} fill={activeCandidate === point.name ? "#e5755d" : "#17253b"} />
                            ))}
                            <LabelList dataKey="name" position="top" fontSize={10} fill="#778397" />
                          </Scatter>
                        </ScatterChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-4 flex gap-3 rounded-xl border border-ink/10 px-4 py-3 dark:border-white/10">
                      <Grid2X2 size={16} className="mt-0.5 shrink-0 text-coral" />
                      <p className="text-xs leading-5 text-muted dark:text-slate-300">
                        This plot shows only two components. It is an illustration of the projection, not a full measure of similarity; the selected k ranking uses all retained components.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </section>

        <section className="mt-7 grid gap-4 md:grid-cols-3">
          <FeatureNote number="01" title="TF–IDF" description="Weights terms by their importance across the role and resume set." />
          <FeatureNote number="02" title="SVD projection" description="Compresses document vectors into a shared k-dimensional space." />
          <FeatureNote number="03" title="Cosine similarity" description="Compares the angle between projected job and resume vectors." />
        </section>
        <AdvancedMathLab jobDescription={jobDescription} files={files} analysis={analysis} />
        <footer className="mt-12 flex flex-col gap-2 border-t border-ink/10 pt-5 text-xs text-muted dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <span>SkillMatch · A transparent linear algebra project</span>
          <span>Files processed in memory · No accounts · No database</span>
        </footer>
      </main>
    </div>
  );
}

function SkillList({ label, values, matched = false }: { label: string; values: string[]; matched?: boolean }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {values.length ? values.slice(0, 8).map((skill) => (
          <span key={skill} className={`skill-chip ${matched ? "skill-matched" : "skill-missing"}`}>{skill}</span>
        )) : <span className="text-xs text-muted">{matched ? "No skills detected" : "None remaining"}</span>}
      </div>
    </div>
  );
}

function ResultTab({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`result-tab ${active ? "result-tab-active" : ""}`}
    >
      {icon}{children}<ChevronDown size={12} className="hidden rotate-[-90deg] sm:block" />
    </button>
  );
}

function FeatureNote({ number, title, description }: { number: string; title: string; description: string }) {
  return (
    <article className="rounded-xl border border-ink/10 bg-white/50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-center gap-3">
        <span className="text-xs font-bold text-coral">{number}</span>
        <h3 className="font-semibold">{title}</h3>
      </div>
      <p className="mt-2 pl-8 text-xs leading-5 text-muted dark:text-slate-300">{description}</p>
    </article>
  );
}

export default App;
