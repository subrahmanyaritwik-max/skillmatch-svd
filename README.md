# SkillMatch

SkillMatch is a small, transparent resume-to-job text comparison app for a linear algebra project. It uses TF-IDF, NumPy's singular value decomposition, and cosine similarity. Scores describe text similarity—not ability, potential, or candidate quality.

## Features

- **Recruiter mode:** compare one job description with multiple PDF or TXT resumes.
- **Student mode:** compare one resume to a job description and inspect matched and missing skills.
- **Math Lab:** inspect singular values and the term-document matrix, choose a rank-bounded `k`, and see rankings change.
- **Skill Galaxy:** plot the job description and resumes along the first two SVD coordinates.
- **Explain My Score:** inspect the strongest positive term contributions to each selected match.
- **What-If:** append a skill to one resume in memory and recompute its similarity. Only simulate skills you genuinely have.
- **Eight fictional sample resumes**, light/dark themes, responsive layout, and keyboard-operable controls.

No login, database, or file storage is used. Contact details are stripped before analysis. Uploads are limited to 5 MB per file, 20 MB combined, and 20 resumes per request.

## Run locally

Use Python 3.10+ and Node.js 18+.

### Backend

In PowerShell:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

The API is available at `http://localhost:8000`; its interactive docs are at `http://localhost:8000/docs`.

### Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`. Vite proxies `/api` requests to the local FastAPI server.

### Tests and production build

```powershell
cd backend
python -m unittest discover -s tests -v

cd ..\frontend
npm run build
```

## How the math works

1. The backend strips common email addresses, phone numbers, and links from the job description and resumes. It then builds a scikit-learn TF-IDF matrix `X`, with documents as rows and terms as columns. The job description is row 0. TF-IDF rows are L2-normalized by the vectorizer.
2. NumPy computes the reduced SVD:

   ```text
   X = U Σ Vᵀ
   ```

   The numerical rank is determined from the singular values using the standard floating-point tolerance `max(X.shape) * eps * σ₁`. The chosen `k` must be between 1 and this rank.
3. Each document is projected into the same `k`-dimensional space:

   ```text
   Zₖ = X Vₖ = Uₖ Σₖ
   ```

4. The score is the cosine similarity between the projected job vector and projected resume vector. At full rank, this equals cosine similarity in the original TF-IDF space. At a reduced rank, cosine values can be negative; the UI displays the value multiplied by 100 rather than clipping or inventing a score.
5. The Math Lab displays `Xᵀ` (terms as rows, documents as columns), all singular values up to the numerical rank, and the rankings for each valid `k`. The matrix table is paged for readability.
6. For a selected resume, term contributions use the projection matrix `Pₖ = VₖᵀVₖ`. The contribution assigned to term `i` is `xᵣᵢ(Pₖxⱼ)ᵢ / (‖Pₖxᵣ‖ ‖Pₖxⱼ‖)`. The UI shows the strongest positive contributions; these are explanatory parts of the cosine calculation, not causal claims.
7. Skill names come from [`backend/skills.json`](backend/skills.json). Detection uses case-insensitive whole-word/phrase matching to avoid substring matches such as “Java” inside “JavaScript”.

The What-If result is calculated by appending the entered skill to the selected resume and rerunning TF-IDF and SVD on the updated in-memory document set. It is a hypothetical text experiment, not evidence that a candidate has the skill.

## API overview

- `GET /api/health` — health check
- `GET /api/skills` — editable skill vocabulary
- `GET /api/samples` — fictional sample job description and resumes
- `POST /api/analyze` — recruiter mode (`job_description`, repeated `files`, optional `k`)
- `POST /api/advanced-math` — advanced linear algebra results (`job_description`, repeated `files`, optional `k`)
- `POST /api/student` — student mode (`job_description`, `file`, optional `k`)
- `POST /api/what-if` — updated similarity (`job_description`, repeated `files`, `candidate_index`, `skill`, `k`)

Supported resume formats are PDF and UTF-8 TXT. Files and extracted text are held only while each request is processed. Candidates are returned as Candidate A, Candidate B, and so on; original filenames and resume text are not returned.

## Deploying with Render and Vercel

Deploy the backend as a Render Web Service with root directory `backend`, build command `pip install -r requirements.txt`, and start command `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set its health check path to `/api/health`.

Deploy the frontend as a Vercel project with root directory `frontend`, build command `npm ci && npm run build`, and output directory `dist`. Set `VITE_API_URL` to the backend's public URL without a trailing slash (for example, `https://skillmatch-svd-1.onrender.com`). Set the Render backend variable `FRONTEND_ORIGINS` to the Vercel site origin; comma-separate additional allowed origins if needed. Leave `VITE_API_URL` unset for local development, where Vite's `/api` proxy is used.
