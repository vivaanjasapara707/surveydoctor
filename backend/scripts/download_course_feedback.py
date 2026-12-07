"""Download the course-feedback sample (BLUEPRINT §14) into data/sample/.

Usage (from backend/):
    python scripts/download_course_feedback.py          # download if missing
    python scripts/download_course_feedback.py --force  # download again and overwrite

Source: Fokoue, E. & Gunduz, N. (2013). Turkiye Student Evaluation [Dataset]. UCI Machine
Learning Repository. https://doi.org/10.24432/C5S02S. Licence: CC BY 4.0.

5,820 evaluations of 13 courses taught by 3 instructors at Gazi University: 12 questions
about the course and 16 about the instructor, each answered 1–5.

Changes made here (as CC BY 4.0 asks, they are stated): the file
``turkiye-student-evaluation_generic.csv`` is used; the 28 question columns get their full
wording from the dataset page as headers, as a real form export would have, and the five
descriptive columns get readable names (instr → Instructor, class → Course, nb.repeat →
Repeat, attendance → Attendance, difficulty → Difficulty). Every value is unchanged.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

import pandas as pd

URL = "https://archive.ics.uci.edu/static/public/262/turkiye+student+evaluation.zip"
MEMBER = "turkiye-student-evaluation_generic.csv"
SAMPLE_DIR = Path(__file__).resolve().parents[1] / "data" / "sample"
CSV_PATH = SAMPLE_DIR / "course_feedback.csv"
SCHEMA_PATH = SAMPLE_DIR / "course_feedback_schema.json"
N_ROWS = 5820

RENAMES = {
    "instr": "Instructor",
    "class": "Course",
    "nb.repeat": "Repeat",
    "attendance": "Attendance",
    "difficulty": "Difficulty",
}

# Verbatim from the UCI dataset page (accessed 11 November 2026).
QUESTIONS = {
    "Q1": "The semester course content, teaching method and evaluation system were provided "
    "at the start.",
    "Q2": "The course aims and objectives were clearly stated at the beginning of the period.",
    "Q3": "The course was worth the amount of credit assigned to it.",
    "Q4": "The course was taught according to the syllabus announced on the first day of class.",
    "Q5": "The class discussions, homework assignments, applications and studies were "
    "satisfactory.",
    "Q6": "The textbook and other courses resources were sufficient and up to date.",
    "Q7": "The course allowed field work, applications, laboratory, discussion and other studies.",
    "Q8": "The quizzes, assignments, projects and exams contributed to helping the learning.",
    "Q9": "I greatly enjoyed the class and was eager to actively participate during the lectures.",
    "Q10": "My initial expectations about the course were met at the end of the period or year.",
    "Q11": "The course was relevant and beneficial to my professional development.",
    "Q12": "The course helped me look at life and the world with a new perspective.",
    "Q13": "The Instructor's knowledge was relevant and up to date.",
    "Q14": "The Instructor came prepared for classes.",
    "Q15": "The Instructor taught in accordance with the announced lesson plan.",
    "Q16": "The Instructor was committed to the course and was understandable.",
    "Q17": "The Instructor arrived on time for classes.",
    "Q18": "The Instructor has a smooth and easy to follow delivery/speech.",
    "Q19": "The Instructor made effective use of class hours.",
    "Q20": "The Instructor explained the course and was eager to be helpful to students.",
    "Q21": "The Instructor demonstrated a positive approach to students.",
    "Q22": "The Instructor was open and respectful of the views of students about the course.",
    "Q23": "The Instructor encouraged participation in the course.",
    "Q24": "The Instructor gave relevant homework assignments/projects, and helped/guided "
    "students.",
    "Q25": "The Instructor responded to questions about the course inside and outside of the "
    "course.",
    "Q26": "The Instructor's evaluation system (midterm and final questions, projects, "
    "assignments, etc.) effectively measured the course objectives.",
    "Q27": "The Instructor provided solutions to exams and discussed them with students.",
    "Q28": "The Instructor treated all students in a right and objective manner.",
}


def schema() -> dict:
    """The sample's schema: two scales (course, instructor), no reverse-worded questions,
    answers 1–5. Short codes Q1–Q28 stand for the long headers."""
    codes = list(QUESTIONS)
    return {
        "items": codes,
        "scales": {"Course": codes[:12], "Instructor": codes[12:]},
        "reverse_items": [],
        "scale_min": 1,
        "scale_max": 5,
        "question_text": dict(QUESTIONS),
    }


def tidy(raw: pd.DataFrame) -> pd.DataFrame:
    expected = [*RENAMES, *QUESTIONS]
    if list(raw.columns) != expected:
        raise ValueError(f"Unexpected columns: {list(raw.columns)}")
    if len(raw) != N_ROWS:
        raise ValueError(f"Expected {N_ROWS} rows, got {len(raw)}.")
    answers = raw[list(QUESTIONS)]
    if not answers.isin([1, 2, 3, 4, 5]).all().all():
        raise ValueError("Some answers are not whole numbers from 1 to 5.")
    return raw.rename(columns={**RENAMES, **QUESTIONS})


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Download the course-feedback sample.")
    parser.add_argument("--force", action="store_true", help="download again and overwrite")
    args = parser.parse_args(argv)
    if CSV_PATH.exists() and SCHEMA_PATH.exists() and not args.force:
        print(f"{CSV_PATH} already present.")
        return 0
    print(f"Downloading {URL} ...")
    try:
        with urllib.request.urlopen(URL, timeout=60) as response:
            archive = zipfile.ZipFile(io.BytesIO(response.read()))
    except (urllib.error.URLError, TimeoutError) as exc:
        print(f"Download failed: {exc}. Check your internet connection and try again.")
        return 1
    with archive.open(MEMBER) as handle:
        data = tidy(pd.read_csv(handle))
    SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
    data.to_csv(CSV_PATH, index=False, lineterminator="\n")
    SCHEMA_PATH.write_text(json.dumps(schema(), indent=2, ensure_ascii=False) + "\n", "utf-8")
    print(f"Saved {len(data):,} evaluations to {CSV_PATH} and the schema to {SCHEMA_PATH}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
