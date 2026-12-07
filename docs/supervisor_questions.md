# Questions for the supervisor

Seven decisions SurveyDoctor needs from you. Each has the current behaviour and a recommendation, so a one-word answer is enough ("keep", or another choice). Details are in `docs/decisions.md` and `docs/verification_log.md`.

7 December 2026

---

**1. Certainty level of the correlation flag rules.** Even-odd, psychometric synonyms and person-total now flag a respondent only when their correlation is *clearly* below the threshold: the upper end of a one-sided 90% confidence interval (Fisher z) is below it. This cut the share flagged on bfi from 24.5% to 5.9% and on DASS from 45.9% to 11.3%. At 10% simulated contamination, more than half of flags are now right for random, same-answer and midpoint responding (precision 0.612, 0.541, 0.572). The cost: zigzag responding is now rarely flagged (recall 0.84 → 0.00 at 5%). 0.90 was chosen after seeing these results.
*Recommendation: keep 0.90.* Options: another level between 0.5 (plain cut-off) and 0.99.

**2. "Unstable" in the robustness check (§7.6).** The blueprint says "direction changes → unstable". Read literally, a non-significant estimate whose sign flips by chance gets the strongest warning. Implemented instead: *unstable* only when the all-respondents result and a variant are **both significant in opposite directions**; *sensitive* when significance changes; otherwise *stable*.
*Recommendation: keep the implemented rule.*

**3. fsQCA: respondents at exactly 0.5 membership.** 792 of 2,782 bfi respondents (28%) have a membership of exactly 0.5 in at least one condition, because scale scores are means of 5 items and the median crossover is itself a common score. Following R's `QCA` package, they belong to no truth-table row.
*Recommendation: move the crossover a tiny amount off the observed scores (for example +0.001), and say so in the report.* Option: keep the `QCA` convention and report the count (current behaviour).

**4. fsQCA in the verdict band.** fsQCA has its own section but no chip in the verdict band at the top of the results, because the design defines no fsQCA status.
*Recommendation: no chip; fsQCA is optional and most users will not declare it.*

**5. fsQCA thresholds not yet checked against a methods text** (`verification_log.md`):
- item 16: necessity threshold, consistency ≥ 0.9;
- item 17: truth-table frequency 1 and PRI 0.7 (raw consistency 0.8 you have already confirmed);
- item 20: calibration-sensitivity shifts: crossover at the 45th/55th percentile, outer anchors at the 90th/10th; scale-point anchors ±0.5.
*Recommendation: confirm as they are, or name the source to follow.*

**6. DASS data for the evaluation.** The proxy evaluation uses the openpsychometrics.org DASS dataset (39,775 respondents). The questionnaire is in the public domain, but no licence is stated for the raw data (`verification_log.md`, item 6). SurveyDoctor does not ship the data; it reports summary results from it.
*Question: may we report these results in the project and a paper?*

**7. Policy pages.** The website now has Privacy and Terms of use pages, written to match exactly what the code does (nothing stored, server in Singapore, India's DPDP Act 2023 named). They are not legal advice.
*Question: can someone qualified at the college read them before the site is shared widely?*
