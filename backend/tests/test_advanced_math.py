import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.math_engine import (
    advanced_math_results,
    eigenvalue_check,
    manual_svd,
    rank_k_errors,
    rank_null_space,
    ranking_stability,
)


class AdvancedMathTests(unittest.TestCase):
    def setUp(self):
        self.matrix = np.array(
            [
                [1.0, 0.0, 1.0],
                [0.0, 1.0, 1.0],
                [1.0, 1.0, 0.0],
            ]
        )
        self.left_vectors, self.singular_values, self.right_vectors = np.linalg.svd(
            self.matrix, full_matrices=False
        )
        self.matrix_rank = int(np.linalg.matrix_rank(self.matrix))
        self.resumes = ["first", "second"]

    def test_rank_k_errors_decrease_to_zero_at_full_rank(self):
        result = rank_k_errors(
            self.matrix,
            self.left_vectors,
            self.singular_values,
            self.right_vectors,
            self.matrix_rank,
        )

        self.assertEqual(result["k"], list(range(1, self.matrix_rank + 1)))
        self.assertAlmostEqual(result["error"][-1], 0.0, places=12)
        self.assertGreater(result["error"][0], result["error"][-1])

    def test_manual_svd_matches_numpy_singular_values(self):
        with patch(
            "app.math_engine.np.linalg.svd",
            side_effect=AssertionError("manual_svd must use eigh"),
        ):
            result = manual_svd(self.matrix, self.singular_values)

        np.testing.assert_allclose(
            result["manual_singular_values"],
            result["numpy_singular_values"],
            rtol=1e-10,
            atol=1e-10,
        )
        self.assertLess(result["maximum_difference"], 1e-10)

    def test_eigenvalue_check_matches_squared_singular_values(self):
        result = eigenvalue_check(self.matrix, self.singular_values, self.matrix_rank)

        self.assertTrue(result["allclose"])
        self.assertEqual(len(result["differences"]), self.matrix_rank)

    def test_rank_and_nullity_use_word_dimension(self):
        result = rank_null_space(self.matrix, self.matrix_rank)

        self.assertEqual(result["number_of_words"], self.matrix.shape[1])
        self.assertEqual(result["nullity"], self.matrix.shape[1] - self.matrix_rank)
        self.assertEqual(len(result["explanation"]), 2)

    def test_ranking_stability_handles_a_single_rank_and_candidate(self):
        one_rank = ranking_stability(
            self.left_vectors[:, :1],
            self.singular_values[:1],
            self.resumes[:1],
            1,
        )

        self.assertEqual(len(one_rank), 1)
        self.assertEqual(one_rank[0]["results"][0]["rank"], 1)
        self.assertEqual(one_rank[0]["results"][0]["candidate"], "Candidate A")
        self.assertTrue(np.isfinite(one_rank[0]["results"][0]["similarity"]))

    def test_ranking_stability_returns_zero_for_zero_length_projections(self):
        result = ranking_stability(
            np.zeros((2, 1)),
            np.array([0.0]),
            self.resumes[:1],
            1,
        )

        self.assertEqual(result[0]["results"][0]["similarity"], 0.0)
        self.assertEqual(result[0]["results"][0]["rank"], 1)

    def test_coordinator_handles_rank_one(self):
        result = advanced_math_results("Python data analysis", ["Python data analysis"])

        self.assertEqual(result["rank_null_space"]["rank"], 1)
        self.assertEqual(len(result["rank_k_error"]["k"]), 1)
        self.assertEqual(len(result["ranking_stability"]), 1)

    def test_endpoint_result_coordinator_returns_all_features(self):
        result = advanced_math_results(
            "Python data analysis statistics",
            ["Python statistics", "graphic design"],
        )

        self.assertEqual(
            set(result),
            {
                "rank_k_error",
                "manual_svd",
                "eigenvalue_check",
                "rank_null_space",
                "ranking_stability",
            },
        )
        self.assertEqual(
            len(result["ranking_stability"]),
            result["rank_null_space"]["rank"],
        )

    def test_advanced_math_endpoint_accepts_analyze_form_payload(self):
        response = TestClient(app).post(
            "/api/advanced-math",
            data={"job_description": "Python data analysis statistics"},
            files=[
                ("files", ("one.txt", b"Python data analysis", "text/plain")),
                ("files", ("two.txt", b"graphic design", "text/plain")),
            ],
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            set(response.json()),
            {
                "rank_k_error",
                "manual_svd",
                "eigenvalue_check",
                "rank_null_space",
                "ranking_stability",
            },
        )


if __name__ == "__main__":
    unittest.main()
