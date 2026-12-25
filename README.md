# SkillMatch: Resume and Job Matching Using SVD

**Live app:** [https://skillmatch-svd.vercel.app/](https://skillmatch-svd.vercel.app/)

**Backend API docs:** [https://skillmatch-svd-1.onrender.com/docs](https://skillmatch-svd-1.onrender.com/docs)

SkillMatch ranks resumes against a job description using linear
algebra. Resumes become TF-IDF vectors, Singular Value Decomposition
(SVD) reduces the term-document matrix to its strongest patterns, and
resumes are ranked by cosine similarity with the job description.

> Scores measure text similarity, not a candidate's ability.

## Features

- Ranking of PDF or TXT resumes with match scores
- Shared skills, missing skills and top contributing words
- Slider for the number of singular values, k
- Privacy: emails, links and phone numbers are removed before analysis
- **Advanced Math Lab**
  - Rank-k approximation error graph
  - Manual SVD checked against NumPy
  - Singular values squared vs eigenvalues of AᵀA
  - Rank and null space display
  - Ranking stability across k

## How it works

1. Clean the text and build the TF-IDF matrix **A** (resumes × words).
2. Compute **A = UΣVᵀ** with `numpy.linalg.svd`.
3. Keep the top k singular values.
4. Project the job description vector into the same space.
5. Rank resumes by cosine similarity.

## Tech stack

- Backend: Python, FastAPI, NumPy, scikit-learn
- Frontend: React, Vite, TypeScript, Recharts

## Run locally

```bash
# Backend
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Use the files in `backend/samples` to try it.

## Syllabus coverage

| Module | Concept |
|---|---|
| 1 | Vectors and scalars with NumPy |
| 2 | Vector spaces, basis, dimension |
| 3 | Matrix operations |
| 4 | Projection, rank, null space |
| 6 | Eigenvalues of AᵀA |
| 10 | SVD and dimensionality reduction |

## Limitations

- Matches words, not real ability
- Scanned resumes need OCR
- SVD works better with more documents
