# Sample datasets

The website's "Try with sample data" buttons and the API's `/api/sample?name=…` serve these files.

## bfi.csv (`name=bfi`)

2,800 respondents to 25 personality items (Big Five Inventory), with gender, education and age.

- Source: the `bfi` dataset of the R package `psych` (Revelle), via the Rdatasets collection.
- Made by `scripts/download_data.py`. The schema is `bfi_schema.json`.

## course_feedback.csv (`name=course_feedback`)

5,820 evaluations of 13 courses taught by 3 instructors at Gazi University (Ankara): 12 questions about the course and 16 about the instructor, each answered 1–5.

- Source: Fokoue, E. & Gunduz, N. (2013). *Turkiye Student Evaluation* [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5S02S
- Licence: [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- Changes (stated as CC BY 4.0 asks): the 28 question columns are renamed to their full wording from the dataset page, as a real form export would have them, and the five descriptive columns get readable names (`instr` → Instructor, `class` → Course, `nb.repeat` → Repeat, `attendance` → Attendance, `difficulty` → Difficulty). Every value is unchanged.
- Made by `scripts/download_course_feedback.py`. The schema is `course_feedback_schema.json`.
