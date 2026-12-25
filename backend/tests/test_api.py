import io
import unittest

from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.main import app


def text_pdf(text: str) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = writer._add_object(
        DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    content = DecodedStreamObject()
    content.set_data(f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("ascii"))
    page[NameObject("/Contents")] = writer._add_object(content)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.job_description = "Python data analysis statistics machine learning"

    def test_health_and_skills_endpoints(self):
        self.assertEqual(self.client.get("/api/health").json(), {"status": "ok"})
        self.assertIn("Python", self.client.get("/api/skills").json()["skills"])

    def test_samples_endpoint_returns_eight_fictional_resumes(self):
        response = self.client.get("/api/samples")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["resumes"]), 8)

    def test_demo_endpoint_analyzes_eight_samples(self):
        response = self.client.post("/api/demo")

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()["candidates"]), 8)

    def test_analyze_accepts_txt_and_returns_anonymous_candidates(self):
        response = self.client.post(
            "/api/analyze",
            data={"job_description": self.job_description},
            files=[
                ("files", ("one.txt", b"Python data analysis statistics", "text/plain")),
                ("files", ("two.txt", b"graphic design illustration", "text/plain")),
            ],
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            response.json()["documents"],
            ["Job description", "Candidate A", "Candidate B"],
        )

    def test_analyze_extracts_text_from_pdf(self):
        response = self.client.post(
            "/api/analyze",
            data={"job_description": self.job_description},
            files=[("files", ("resume.pdf", text_pdf("Python data analysis statistics"), "application/pdf"))],
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["documents"], ["Job description", "Candidate A"])

    def test_student_endpoint_rejects_non_utf8_text(self):
        response = self.client.post(
            "/api/student",
            data={"job_description": self.job_description},
            files={"file": ("resume.txt", b"\xff", "text/plain")},
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("UTF-8", response.json()["detail"])

    def test_what_if_returns_recomputed_similarity_change(self):
        response = self.client.post(
            "/api/what-if",
            data={
                "job_description": self.job_description,
                "candidate_index": "1",
                "skill": "Python",
                "k": "1",
            },
            files=[
                ("files", ("one.txt", b"Python data analysis statistics", "text/plain")),
                ("files", ("two.txt", b"graphic design illustration", "text/plain")),
            ],
        )

        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertAlmostEqual(result["change"], result["after"] - result["before"])

    def test_upload_rejects_unsupported_extensions(self):
        response = self.client.post(
            "/api/analyze",
            data={"job_description": self.job_description},
            files=[("files", ("resume.docx", io.BytesIO(b"content"), "application/octet-stream"))],
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("PDF or TXT", response.json()["detail"])

    def test_blank_job_description_returns_actionable_error(self):
        response = self.client.post(
            "/api/analyze",
            data={"job_description": " "},
            files=[("files", ("resume.txt", b"Python data analysis", "text/plain"))],
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("job description", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
