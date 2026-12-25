import re
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer


EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
URL_RE = re.compile(
    r"(?:https?://|www\.)\S+|\b[\w.-]+\.(?:com|org|net|edu|gov|io|co|dev)\b\S*",
    re.IGNORECASE,
)
PHONE_RE = re.compile(r"(?<!\w)\+?\d[\d\s().-]{8,}\d(?!\w)")


def sanitize_text(text: str) -> str:
    """Remove common contact details before text is analyzed."""
    text = EMAIL_RE.sub(" ", text)
    text = URL_RE.sub(" ", text)
    return PHONE_RE.sub(
        lambda match: " " if sum(character.isdigit() for character in match.group()) >= 10 else match.group(),
        text,
    )


def _cosine(left: np.ndarray, right: np.ndarray) -> float:
    denominator = float(np.linalg.norm(left) * np.linalg.norm(right))
    if denominator == 0:
        return 0.0
    return float(np.dot(left, right) / denominator)


def _contains_skill(text: str, skill: str) -> bool:
    return re.search(r"(?<!\w)" + re.escape(skill.casefold()) + r"(?!\w)", text) is not None


def analyze_documents(
    job_description: str,
    resumes: list[str],
    skills: list[str],
    k: int | None = None,
) -> dict[str, Any]:
    if not resumes:
        raise ValueError("Upload at least one resume.")

    documents = [sanitize_text(job_description)] + [sanitize_text(resume) for resume in resumes]
    vectorizer = TfidfVectorizer(max_features=2000, stop_words="english")
    try:
        document_term_matrix = vectorizer.fit_transform(documents).toarray()
    except ValueError as error:
        raise ValueError("The job description and resumes need more analyzable text.") from error

    terms = vectorizer.get_feature_names_out()
    # SVD is applied to the document-by-term TF-IDF matrix. Its rows project
    # into the same latent space through U_k @ S_k.
    left_vectors, singular_values, right_vectors = np.linalg.svd(
        document_term_matrix, full_matrices=False
    )
    if singular_values.size == 0 or singular_values[0] == 0:
        raise ValueError("The supplied documents do not contain analyzable terms.")

    tolerance = max(document_term_matrix.shape) * np.finfo(float).eps * singular_values[0]
    matrix_rank = int(np.count_nonzero(singular_values > tolerance))
    if matrix_rank == 0:
        raise ValueError("The supplied documents do not contain analyzable terms.")

    selected_k = matrix_rank if k is None else k
    if isinstance(selected_k, bool) or not isinstance(selected_k, int):
        raise ValueError("k must be an integer.")
    if selected_k < 1 or selected_k > matrix_rank:
        raise ValueError(f"k must be between 1 and the matrix rank ({matrix_rank}).")

    job_vector = document_term_matrix[0]
    candidates: list[dict[str, Any]] = []
    rankings_by_k: list[dict[str, Any]] = []

    for component_count in range(1, matrix_rank + 1):
        projected_documents = left_vectors[:, :component_count] * singular_values[:component_count]
        job_projection = projected_documents[0]
        scored = [
            {
                "candidate": f"Candidate {chr(ord('A') + index)}",
                "similarity": _cosine(job_projection, projected_documents[index + 1]),
            }
            for index in range(len(resumes))
        ]
        scored.sort(key=lambda result: result["similarity"], reverse=True)
        rankings_by_k.append({"k": component_count, "ranking": scored})

    selected_components = right_vectors[:selected_k]
    projected_documents = left_vectors[:, :selected_k] * singular_values[:selected_k]
    job_projection = projected_documents[0]
    term_projection = selected_components.T @ (selected_components @ job_vector)
    normalized_job = documents[0].casefold()
    relevant_skills = [
        skill for skill in skills if skill.strip() and _contains_skill(normalized_job, skill)
    ]

    for index, resume in enumerate(resumes):
        candidate_projection = projected_documents[index + 1]
        similarity = _cosine(job_projection, candidate_projection)
        normalized_resume = sanitize_text(resume).casefold()
        matched_skills = [
            skill for skill in relevant_skills if _contains_skill(normalized_resume, skill)
        ]
        missing_skills = [
            skill for skill in relevant_skills if not _contains_skill(normalized_resume, skill)
        ]
        denominator = float(np.linalg.norm(job_projection) * np.linalg.norm(candidate_projection))
        if denominator:
            contributions = (
                document_term_matrix[index + 1] * term_projection / denominator
            )
        else:
            contributions = np.zeros_like(job_vector)
        top_contributions = np.argsort(contributions)[::-1][:8]
        candidates.append(
            {
                "candidate": f"Candidate {chr(ord('A') + index)}",
                "similarity": similarity,
                "matched_skills": matched_skills,
                "missing_skills": missing_skills,
                "contributors": [
                    {"term": str(terms[term_index]), "contribution": float(contributions[term_index])}
                    for term_index in top_contributions
                    if contributions[term_index] > 0
                ],
            }
        )

    candidates.sort(key=lambda result: result["similarity"], reverse=True)
    return {
        "k": selected_k,
        "matrix_rank": matrix_rank,
        "terms": terms.tolist(),
        "documents": ["Job description"]
        + [f"Candidate {chr(ord('A') + index)}" for index in range(len(resumes))],
        "term_document_matrix": document_term_matrix.T.tolist(),
        "singular_values": singular_values[:matrix_rank].tolist(),
        "candidates": candidates,
        "rankings_by_k": rankings_by_k,
        "galaxy": [
            {
                "name": name,
                "x": float(left_vectors[index, 0] * singular_values[0]),
                "y": float(left_vectors[index, 1] * singular_values[1])
                if matrix_rank > 1
                else 0.0,
                "kind": "job" if index == 0 else "candidate",
            }
            for index, name in enumerate(
                ["Job description"]
                + [f"Candidate {chr(ord('A') + index)}" for index in range(len(resumes))]
            )
        ],
    }


def simulate_skill(
    job_description: str,
    resumes: list[str],
    candidate_index: int,
    skill: str,
    skills: list[str],
    k: int,
) -> dict[str, float]:
    if not skill.strip():
        raise ValueError("Enter a skill to simulate.")
    if candidate_index < 0 or candidate_index >= len(resumes):
        raise ValueError("The selected candidate does not exist.")

    before = analyze_documents(job_description, resumes, skills, k)
    updated_resumes = list(resumes)
    updated_resumes[candidate_index] = f"{updated_resumes[candidate_index]} {skill.strip()}"
    after = analyze_documents(job_description, updated_resumes, skills, k)
    candidate_name = f"Candidate {chr(ord('A') + candidate_index)}"
    before_score = next(
        candidate["similarity"]
        for candidate in before["candidates"]
        if candidate["candidate"] == candidate_name
    )
    after_score = next(
        candidate["similarity"]
        for candidate in after["candidates"]
        if candidate["candidate"] == candidate_name
    )
    return {
        "before": before_score,
        "after": after_score,
        "change": after_score - before_score,
    }


# Truncated SVD gives the best rank-k approximation in Frobenius norm.
def rank_k_errors(
    matrix: np.ndarray,
    left_vectors: np.ndarray,
    singular_values: np.ndarray,
    right_vectors: np.ndarray,
    matrix_rank: int,
) -> dict[str, list[float] | list[int]]:
    component_counts = list(range(1, matrix_rank + 1))
    errors = [
        float(
            np.linalg.norm(
                matrix
                - (left_vectors[:, :component_count] * singular_values[:component_count])
                @ right_vectors[:component_count, :],
                ord="fro",
            )
        )
        for component_count in component_counts
    ]
    return {"k": component_counts, "error": errors}


# The eigendecomposition of AᵀA supplies right singular vectors and squared singular values.
def manual_svd(
    matrix: np.ndarray, numpy_singular_values: np.ndarray
) -> dict[str, float | list[float]]:
    eigenvalues, right_vectors = np.linalg.eigh(matrix.T @ matrix)
    order = np.argsort(eigenvalues)[::-1]
    component_count = min(matrix.shape)
    ordered_eigenvalues = eigenvalues[order[:component_count]]
    singular_values = np.sqrt(np.clip(ordered_eigenvalues, 0, None))
    ordered_right_vectors = right_vectors[:, order[:component_count]]
    left_products = matrix @ ordered_right_vectors
    left_vectors = np.divide(
        left_products,
        singular_values[np.newaxis, :],
        out=np.zeros_like(left_products),
        where=singular_values[np.newaxis, :] > 0,
    )
    maximum_difference = (
        float(np.max(np.abs(singular_values - numpy_singular_values)))
        if singular_values.size
        else 0.0
    )
    return {
        "manual_singular_values": singular_values.tolist(),
        "numpy_singular_values": numpy_singular_values.tolist(),
        "maximum_difference": maximum_difference,
    }


# Eigenvalues of AᵀA match the squares of A's singular values.
def eigenvalue_check(
    matrix: np.ndarray, singular_values: np.ndarray, matrix_rank: int
) -> dict[str, bool | list[float]]:
    eigenvalues = np.linalg.eigvalsh(matrix.T @ matrix)[::-1][:matrix_rank]
    squared_singular_values = singular_values[:matrix_rank] ** 2
    differences = squared_singular_values - eigenvalues
    return {
        "squared_singular_values": squared_singular_values.tolist(),
        "eigenvalues": eigenvalues.tolist(),
        "differences": differences.tolist(),
        "allclose": bool(np.allclose(squared_singular_values, eigenvalues)),
    }


# The right null space has one dimension for each word direction outside the row space.
def rank_null_space(matrix: np.ndarray, matrix_rank: int) -> dict[str, int | list[str]]:
    number_of_words = int(matrix.shape[1])
    nullity = max(0, number_of_words - matrix_rank)
    return {
        "rank": matrix_rank,
        "number_of_words": number_of_words,
        "dropped_dimensions": nullity,
        "nullity": nullity,
        "explanation": [
            "The null space contains word combinations that do not change any resume's TF-IDF representation.",
            "In this model, these are word combinations that no resume can tell apart.",
        ],
    }


# Projecting each document onto its first k left-singular directions gives the existing cosine score.
def ranking_stability(
    left_vectors: np.ndarray,
    singular_values: np.ndarray,
    resumes: list[str],
    matrix_rank: int,
) -> list[dict[str, int | list[dict[str, float | int | str]]]]:
    rankings_by_k: list[dict[str, int | list[dict[str, float | int | str]]]] = []
    for component_count in range(1, matrix_rank + 1):
        projected_documents = (
            left_vectors[:, :component_count] * singular_values[:component_count]
        )
        job_projection = projected_documents[0]
        scored = [
            {
                "candidate": f"Candidate {chr(ord('A') + index)}",
                "similarity": _cosine(job_projection, projected_documents[index + 1]),
            }
            for index in range(len(resumes))
        ]
        scored.sort(key=lambda result: result["similarity"], reverse=True)
        rankings_by_k.append(
            {
                "k": component_count,
                "results": [
                    {**result, "rank": position}
                    for position, result in enumerate(scored, start=1)
                ],
            }
        )
    return rankings_by_k


# A single TF-IDF/SVD decomposition supplies all five advanced math results.
def advanced_math_results(
    job_description: str, resumes: list[str], k: int | None = None
) -> dict[str, Any]:
    if not resumes:
        raise ValueError("Upload at least one resume.")

    documents = [sanitize_text(job_description)] + [sanitize_text(resume) for resume in resumes]
    vectorizer = TfidfVectorizer(max_features=2000, stop_words="english")
    try:
        matrix = vectorizer.fit_transform(documents).toarray()
    except ValueError as error:
        raise ValueError("The job description and resumes need more analyzable text.") from error

    left_vectors, singular_values, right_vectors = np.linalg.svd(matrix, full_matrices=False)
    if singular_values.size == 0 or singular_values[0] == 0:
        raise ValueError("The supplied documents do not contain analyzable terms.")
    tolerance = max(matrix.shape) * np.finfo(float).eps * singular_values[0]
    matrix_rank = int(np.count_nonzero(singular_values > tolerance))
    if matrix_rank == 0:
        raise ValueError("The supplied documents do not contain analyzable terms.")
    if isinstance(k, bool) or (k is not None and not isinstance(k, int)):
        raise ValueError("k must be an integer.")
    if k is not None and (k < 1 or k > matrix_rank):
        raise ValueError(f"k must be between 1 and the matrix rank ({matrix_rank}).")

    return {
        "rank_k_error": rank_k_errors(
            matrix, left_vectors, singular_values, right_vectors, matrix_rank
        ),
        "manual_svd": manual_svd(matrix, singular_values),
        "eigenvalue_check": eigenvalue_check(matrix, singular_values, matrix_rank),
        "rank_null_space": rank_null_space(matrix, matrix_rank),
        "ranking_stability": ranking_stability(
            left_vectors, singular_values, resumes, matrix_rank
        ),
    }
