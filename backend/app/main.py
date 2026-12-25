import json
import os
from io import BytesIO
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.math_engine import analyze_documents, simulate_skill


ROOT = Path(__file__).resolve().parents[1]
MAX_FILES = 20
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_TOTAL_BYTES = 20 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".txt"}
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

app = FastAPI(title="SkillMatch API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def load_skills() -> list[str]:
    with (ROOT / "skills.json").open(encoding="utf-8") as skills_file:
        skills = json.load(skills_file)
    if not isinstance(skills, list) or not all(isinstance(skill, str) for skill in skills):
        raise RuntimeError("skills.json must contain a list of strings.")
    return skills


async def extract_resumes(files: list[UploadFile]) -> list[str]:
    if not files:
        raise HTTPException(status_code=400, detail="Upload at least one PDF or TXT resume.")
    if len(files) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"Upload no more than {MAX_FILES} resumes.")

    extracted: list[str] = []
    total_bytes = 0
    for upload in files:
        extension = Path(upload.filename or "").suffix.casefold()
        if extension not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"{upload.filename or 'A file'} is not a PDF or TXT file.",
            )

        payload = await upload.read(MAX_FILE_BYTES + 1)
        total_bytes += len(payload)
        if len(payload) > MAX_FILE_BYTES:
            raise HTTPException(status_code=413, detail="Each resume must be 5 MB or smaller.")
        if total_bytes > MAX_TOTAL_BYTES:
            raise HTTPException(status_code=413, detail="The combined upload must be 20 MB or smaller.")

        if extension == ".txt":
            try:
                text = payload.decode("utf-8-sig")
            except UnicodeDecodeError as error:
                raise HTTPException(status_code=400, detail="TXT resumes must use UTF-8 encoding.") from error
        else:
            try:
                reader = PdfReader(BytesIO(payload), strict=False)
                text = "\n".join(page.extract_text() or "" for page in reader.pages)
            except PdfReadError as error:
                raise HTTPException(
                    status_code=400,
                    detail=f"{upload.filename or 'The PDF'} could not be read.",
                ) from error

        if not text.strip():
            raise HTTPException(
                status_code=400,
                detail=f"{upload.filename or 'A resume'} contains no extractable text.",
            )
        extracted.append(text)
    return extracted


def run_analysis(job_description: str, resumes: list[str], k: int | None):
    if not job_description.strip():
        raise HTTPException(status_code=400, detail="Enter a job description.")
    try:
        return analyze_documents(job_description, resumes, load_skills(), k)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/skills")
def skills():
    return {"skills": load_skills()}


@app.get("/api/samples")
def samples():
    sample_dir = ROOT / "samples"
    sample_paths = sorted(sample_dir.glob("resume_*.txt"))
    if len(sample_paths) != 8:
        raise HTTPException(status_code=500, detail="The eight fictional demo resumes are unavailable.")
    return {
        "job_description": (sample_dir / "job_description.txt").read_text(encoding="utf-8"),
        "resumes": [path.read_text(encoding="utf-8") for path in sample_paths],
    }


@app.post("/api/analyze")
async def analyze(
    job_description: str = Form(...),
    files: list[UploadFile] = File(...),
    k: int | None = Form(None),
):
    resumes = await extract_resumes(files)
    return run_analysis(job_description, resumes, k)


@app.post("/api/student")
async def student_analysis(
    job_description: str = Form(...),
    file: UploadFile = File(...),
    k: int | None = Form(None),
):
    resumes = await extract_resumes([file])
    return run_analysis(job_description, resumes, k)


@app.post("/api/what-if")
async def what_if(
    job_description: str = Form(...),
    files: list[UploadFile] = File(...),
    candidate_index: int = Form(...),
    skill: str = Form(...),
    k: int = Form(...),
):
    resumes = await extract_resumes(files)
    try:
        return simulate_skill(job_description, resumes, candidate_index, skill, load_skills(), k)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.post("/api/demo")
def demo_analysis(k: int | None = Form(None)):
    sample_dir = ROOT / "samples"
    sample_paths = sorted(sample_dir.glob("resume_*.txt"))
    if len(sample_paths) != 8:
        raise HTTPException(status_code=500, detail="The eight fictional demo resumes are unavailable.")
    job_path = sample_dir / "job_description.txt"
    job_description = job_path.read_text(encoding="utf-8")
    resumes = [path.read_text(encoding="utf-8") for path in sample_paths]
    return run_analysis(job_description, resumes, k)


@app.post("/api/advanced-math")
async def advanced_math(
    job_description: str = Form(...),
    files: list[UploadFile] = File(...),
    k: int | None = Form(None),
):
    resumes = await extract_resumes(files)
    if not job_description.strip():
        raise HTTPException(status_code=400, detail="Enter a job description.")
    from app.math_engine import advanced_math_results

    try:
        return advanced_math_results(job_description, resumes, k)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
