import unittest

import numpy as np

from app.math_engine import analyze_documents, sanitize_text, simulate_skill


class MathEngineTests(unittest.TestCase):
    def setUp(self):
        self.job = "Python data analysis statistics machine learning"
        self.resumes = [
            "Python data analysis and statistics",
            "Experienced graphic design and illustration",
        ]
        self.skills = ["Python", "statistics", "machine learning", "SQL"]

    def test_analysis_returns_rank_bounded_svd_scores_and_matrix(self):
        result = analyze_documents(self.job, self.resumes, self.skills, k=1)

        self.assertLessEqual(result["k"], result["matrix_rank"])
        self.assertEqual(len(result["singular_values"]), result["matrix_rank"])
        self.assertEqual(len(result["term_document_matrix"]), len(result["terms"]))
        self.assertEqual(result["documents"], ["Job description", "Candidate A", "Candidate B"])
        self.assertGreater(
            next(candidate["similarity"] for candidate in result["candidates"] if candidate["candidate"] == "Candidate A"),
            next(candidate["similarity"] for candidate in result["candidates"] if candidate["candidate"] == "Candidate B"),
        )

    def test_invalid_component_count_is_reported(self):
        with self.assertRaisesRegex(ValueError, "matrix rank"):
            analyze_documents(self.job, self.resumes, self.skills, k=999)

    def test_full_rank_similarity_matches_original_tfidf_cosine(self):
        result = analyze_documents(self.job, self.resumes, self.skills)
        candidate = next(item for item in result["candidates"] if item["candidate"] == "Candidate A")
        matrix = np.asarray(result["term_document_matrix"]).T
        job_vector, resume_vector = matrix[0], matrix[1]
        expected = float(np.dot(job_vector, resume_vector) / (np.linalg.norm(job_vector) * np.linalg.norm(resume_vector)))

        self.assertAlmostEqual(candidate["similarity"], expected, places=10)

    def test_privacy_scrubbing_removes_contact_details(self):
        cleaned = sanitize_text(
            "Email alex@example.com, call +1 (415) 555-0198, or visit https://example.com/profile"
        )
        self.assertNotIn("alex@example.com", cleaned)
        self.assertNotIn("415", cleaned)
        self.assertNotIn("example.com", cleaned)

    def test_skill_detection_does_not_match_substrings(self):
        result = analyze_documents(
            "Java and JavaScript interface development",
            ["JavaScript interface development"],
            ["Java", "JavaScript"],
        )

        self.assertEqual(result["candidates"][0]["matched_skills"], ["JavaScript"])
        self.assertEqual(result["candidates"][0]["missing_skills"], ["Java"])

    def test_skill_gaps_only_include_skills_in_the_job_description(self):
        result = analyze_documents(self.job, self.resumes, self.skills)
        candidate = next(item for item in result["candidates"] if item["candidate"] == "Candidate A")

        self.assertEqual(candidate["matched_skills"], ["Python", "statistics"])
        self.assertEqual(candidate["missing_skills"], ["machine learning"])

    def test_what_if_recomputes_similarity_for_the_added_skill(self):
        result = simulate_skill(self.job, self.resumes, 1, "Python", self.skills, 1)

        self.assertAlmostEqual(result["before"], -0.0, places=10)
        self.assertGreater(result["after"], result["before"])
        self.assertAlmostEqual(result["change"], result["after"] - result["before"])

    def test_empty_analyzable_input_is_reported(self):
        with self.assertRaisesRegex(ValueError, "analyzable text"):
            analyze_documents("the and or", ["the and"], self.skills)


if __name__ == "__main__":
    unittest.main()
