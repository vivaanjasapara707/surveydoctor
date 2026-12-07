"""Save real API responses as the website's test fixtures (src/test/fixtures/).

The component tests use these files instead of hand-written data, so they must come from the
running API. Run after any change to the API's responses:

    cd backend && uvicorn api.main:app          (in one terminal)
    python frontend/scripts/update_fixtures.py  (from the repository root, in another)
    cd frontend && npx prettier --write src/test/fixtures   (the repository's JSON layout)

Standard library only. Set SURVEYDOCTOR_API to use another address.
"""

from __future__ import annotations

import json
import os
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
API = os.environ.get("SURVEYDOCTOR_API", "http://localhost:8000").rstrip("/")
OUT = ROOT / "frontend" / "src" / "test" / "fixtures"
SAMPLES = ROOT / "backend" / "data" / "sample"
FORMS_CSV = ROOT / "backend" / "tests" / "fixtures" / "google_forms_sample.csv"


def get(path: str) -> dict:
    with urllib.request.urlopen(API + path) as response:
        return json.load(response)


def post(path: str, file: Path, **fields: str) -> dict:
    """A multipart POST with the file and text fields, as the website sends it."""
    boundary = uuid.uuid4().hex
    parts = []
    for name, value in fields.items():
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n'
            f"{value}\r\n".encode()
        )
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
        f'filename="{file.name}"\r\nContent-Type: text/csv\r\n\r\n'.encode()
        + file.read_bytes()
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode())
    request = urllib.request.Request(
        API + path,
        data=b"".join(parts),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def save(name: str, data: dict) -> None:
    path = OUT / name
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {path.relative_to(ROOT)}")


def main() -> None:
    bfi_csv, feedback_csv = SAMPLES / "bfi.csv", SAMPLES / "course_feedback.csv"
    bfi_schema = get("/api/sample?name=bfi")["schema"]
    feedback_schema = get("/api/sample?name=course_feedback")["schema"]
    save("sample_schema_bfi.json", bfi_schema)
    save("inspect_bfi.json", post("/api/inspect", bfi_csv))
    save("inspect_course_feedback.json", post("/api/inspect", feedback_csv))
    save("inspect_google_forms.json", post("/api/inspect", FORMS_CSV))
    save("analyze_bfi.json", post("/api/analyze", bfi_csv, schema=json.dumps(bfi_schema)))
    save(
        "analyze_course_feedback.json",
        post("/api/analyze", feedback_csv, schema=json.dumps(feedback_schema)),
    )
    analyses = {
        "robustness_bfi_gender.json": {
            "type": "group_comparison", "scale": "Agreeableness", "group_column": "gender",
            "group_a": "1", "group_b": "2",
        },  # fmt: skip
        "robustness_bfi_correlation.json": {
            "type": "correlation", "scale_x": "Neuroticism", "scale_y": "Extraversion",
        },  # fmt: skip
    }
    for name, analysis in analyses.items():
        body = post(
            "/api/robustness", bfi_csv, schema=json.dumps(bfi_schema), analysis=json.dumps(analysis)
        )
        save(name, body)


if __name__ == "__main__":
    main()
