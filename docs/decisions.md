# Technical decisions

Each entry records a choice the blueprint left open (or a forced deviation) and why. Newest stage last.

## Stage 1 — 6 October 2026

### Environment and versions
- **Python 3.11 via uv.** The machine had Python 3.13/3.14 but not 3.11, so the venv is created with `uv venv --seed --python 3.11 .venv` (uv downloads CPython 3.11.15).
- **scikit-learn pinned to 1.7.2 (below 1.8).** With scikit-learn 1.9.1, `FactorAnalyzer.fit` failed with `TypeError: check_array() got an unexpected keyword argument 'force_all_finite'` (factor_analyzer 0.5.1 uses an argument that scikit-learn removed). This is the risk named in BLUEPRINT §3/§13. With 1.7.2, EFA, KMO and Bartlett ran in a smoke test.
- **Plain `uvicorn`, without the `[standard]` extras**, to avoid adding packages that §3 doesn't list. `requirements.txt` was installed into a clean venv and the tests passed there.
- **pandas 3.0** (the latest release) is used. Its string dtype and copy-on-write behaviour are handled in `io.py`.

### CSV loading (`io.load_csv`)
- Every cell is read as text. Conversion to numbers happens only for item columns, in `prepare_data`, so text labels and numbers are handled the same way.
- These values count as missing after trimming: `"", NA, N/A, n/a, na, NaN, nan, null, NULL, #N/A`. "None" is not on the list because it can be a genuine free-text answer.
- Encoding: UTF-8 (with or without BOM) first, then Windows-1252 (Excel's default on Windows).
- Rows are parsed with Python's `csv` module, not `pandas.read_csv`. pandas silently drops extra fields when a row is longer than the header. A longer row is now an error naming the line, and a shorter row is padded with missing values.
- A column with an empty header and no data is ignored. Excel adds one for a trailing comma, and it holds nothing. An empty header over data is an error.

### Answers and labels
- A valid answer is a **whole number** from `scale_min` to `scale_max`. Fractions (2.5), out-of-range values and unknown labels become missing and are counted per item, with up to 5 example values.
- If a `label_map` exists, numeric answers are still accepted. Forms can mix linear-scale questions, which export numbers, with labelled multiple-choice questions.
- **Label detection:** the set (agreement, frequency or satisfaction; 5 or 7 points) that matches the most distinct observed labels wins. On a tie, the 5-point set is chosen and the other sets are returned as `alternatives`. Example: only "Agree" and "Disagree" appear, so it could be 5- or 7-point. The user confirms in the app. Unknown labels are reported, never guessed.
- "Neutral" counts as a spelling of the midpoint in the agreement and satisfaction sets.

### Personal columns
- A column is treated as personal if **at least half its values are email addresses**, or if **its header mentions email, name, surname, username, phone, mobile or address and its values are not rating answers**. The second condition stops a rating question such as "How often do you check your email?" being excluded.
- Personal columns are left out of item suggestions, short codes, value listings, previews and `PreparedData.meta`, so they cannot reach any download. Each exclusion is reported as a data issue.
- If the declared ID column looks personal, `prepare_data` raises an error instead of exposing it. Respondents are then identified by row number.

### Item suggestions
- A column is suggested as an item if at least **80%** of its non-missing answers are rating-like (a known label, or a whole number from −10 to 10, with at most 11 distinct numbers) and it has at least 2 distinct values. The 80% rule keeps a column with one typo; the ±10 bound excludes ages. This is only a suggestion; the user chooses the items.

### Short codes
- Headers that are already short identifiers (letter first; letters, digits, `_` or `.`; at most 16 characters, e.g. `A1`, `age`, `Timestamp`) keep their name. Other headers become Q1, Q2, … in column order, skipping codes already taken. `question_text` stores code → original header, and `prepare_data` renames columns with it.

### Rows and scoring
- The index of `PreparedData` frames is the respondent's 0-based position among the CSV's data rows. Removed rows keep their gaps, so flags can always be traced back to the file.
- Blank and invalid answers are counted among the respondents who were kept. Respondents with no valid answer at all are removed and counted once, in their own issue, so nothing is counted twice.
- `scale_scores` (the mean of a scale's scored items, given only when at least 80% of its items are answered, per §7.6) lives in `io.py` because it is scoring. Later stages (robustness) reuse it.
- Durations: missing, non-numeric and negative values become missing and are counted in one issue.

### Sample data
- The Rdatasets row-name column of bfi is renamed to `id`, and `id` is declared as `id_column` in `bfi_schema.json`. All values are saved exactly as downloaded.

## Stage 2 — 6 October 2026

### Environment
- `backend/.venv` was missing at the start of this session. It was recreated as the README describes (`uv venv --seed --python 3.11 .venv`, then the pinned `requirements.txt` and `requirements-dev.txt`). No new dependencies.

### Careless-response indices (`careless.py`)
- **Warnings.** Each index function takes an optional `warnings: list[str]` and appends a plain-English reason for anything it could not compute (a whole index, or a count of respondents). `compute_indices(prepared, schema, warnings=None)` keeps the blueprint's return type (`pd.DataFrame`), and the pipeline will pass its `Results.warnings` list.
- **Two-column indices.** `mahalanobis` returns `mahalanobis` (D²) and `mahalanobis_p`. `even_odd` returns `even_odd` (raw r) and `even_odd_sb` (Spearman–Brown). All other indices return one Series. `INDEX_DIRECTIONS` records the careless direction of every column, for flagging and the composite in Stage 3.
- **Minimum data for per-respondent correlations.** Even-odd, psychometric synonyms and person-total use one shared helper (`rowwise_pearson`). It returns NaN when a respondent has fewer than 3 usable points (scales, pairs or items) or no variance on either side, because a correlation from 2 points is always ±1. "Usable" means both values are present.
- **Even-odd halves** follow questionnaire order (the order of `schema.items`), not the order a scale's items are listed in. Half means use the answered items of each half. A scale counts for a respondent only if both halves have at least one answer.
- **Spearman–Brown is missing (NaN) whenever the raw even-odd r is negative.** The correction 2r/(1+r) estimates full-length reliability from a half-length correlation, which only makes sense for r ≥ 0. For negative r the formula falls below −1 (on bfi it reached about −94, at r = −0.979) and is undefined at r = −1, so the number would look like a correlation but not behave like one. The raw r is always kept, and flag rules use the raw r (§7.2), so no respondent loses evidence. On bfi, 230 respondents have a negative raw r and therefore no corrected value. Owner decision, 6 October 2026.
- **Mahalanobis** needs more complete respondents than items; otherwise the whole index is NaN with a warning. Negative D² from rounding is clipped to 0. Degrees of freedom stay equal to the number of items even when Σ is singular (pseudo-inverse), as specified.
- **Psychometric synonyms.** Pairs are taken from the upper triangle in questionnaire order (earlier item first), with correlation strictly greater than the critical value. The ≥ 3 rule applies to the pairs found in the data and to each respondent's fully answered pairs.
- **The psychsyn critical value is a parameter** (`critval` in `psychsyn`, `psychsyn_critval` in `compute_indices`), default 0.60 as in §7.1.
- **Stage 3 compares psychsyn against R (`careless::psychsyn`) at both critval 0.60 and 0.50.** bfi has only one pair above 0.60, so at the default both implementations return missing values for everyone and the comparison would check nothing. At 0.50, running `synonym_pairs` on bfi finds 5 pairs (A3–A5 0.504, N1–N2 0.707, N1–N3 0.556, N2–N3 0.549, N3–N4 0.520), and psychsyn is computed for 2,628 of 2,800 respondents, so there is a real numeric comparison. Owner decision, 6 October 2026.
- **Person-total.** A respondent's leave-one-out mean for an item they skipped is the ordinary item mean (their answer is not in it).
- **No duration column.** `seconds_per_item` is left out of the table. The "response-time screening not performed" limitation will be written by `text.py` (§7.10).

### Observed on the bfi sample (from running `compute_indices`)
- Only one item pair correlates above 0.60 (N1–N2, r = 0.707), so psychometric synonyms are NaN for everyone, with a warning, under the default rule. This follows the spec; the report will need to explain it.
- 364 respondents have at least one missing answer, so they have no Mahalanobis distance.

## Stage 3 — 6 October 2026

### R setup
- R 4.6.1 is installed at `C:\Program Files\R\R-4.6.1` and is not on PATH, so scripts are run with the full path to `Rscript.exe`. The packages (careless 1.2.2, psych 2.6.9, GPArotation 2026.8.2, jsonlite 2.0.0) were installed into R's per-user library (`R_LIBS_USER`, under `%LOCALAPPDATA%\R\win-library\4.6`), because the system library in Program Files needs administrator rights. Rscript finds that library automatically.

### Flag rules (`flagging.py`)
- **`DEFAULT_RULES`** maps each rule to `{"enabled": bool, <threshold>: number}`. The threshold keys are `share_of_items` (longstring), `p_below` (Mahalanobis), `r_below` (even-odd, psychsyn, person-total) and `seconds_below` (seconds per item). `merge_rules` lays user settings over the defaults and rejects unknown names or out-of-range values with a plain-English message.
- **`apply_flags(indices, rules=None, *, n_items, warnings=None)`.** The blueprint's `apply_flags(indices, rules)` cannot compute the longstring threshold (ceil(0.5 × number of items)) from the index table alone, so `n_items` is a required keyword argument.
- **Boundaries.** Longstring fires at or above its threshold (the blueprint writes "≥"); every other rule fires strictly below its threshold (the blueprint writes "<"). Example: p = 0.001 exactly is not flagged.
- **Missing index values never fire a rule.** A respondent with no Mahalanobis distance (a missing answer) cannot be flagged by that rule. Missing evidence is treated as no evidence, not as suspicious.
- **Rules that cannot be applied are left out**, not reported as flagging nobody. If a rule's index is missing for every respondent (e.g. psychsyn on bfi), the rule has no column in the flag table and a warning is added. A missing duration column drops the speed rule silently; `text.py` will state the limitation (§7.10).
- **Reasons** are fixed templates: "Longstring 25 (threshold 13)", "Mahalanobis D² 63.2, p < 0.001 (threshold p < 0.001)", "Even-odd r = 0.27 (threshold < 0.30)", "Person-total r = -0.06 (threshold < 0.00)", "1.5 seconds per item (threshold < 2)", joined with "; ".

### Composite score
- **Indices used:** longstring, Mahalanobis D², raw even-odd r, psychsyn, person-total and seconds per item (`COMPOSITE_INDICES`), whichever are present and computed for at least one respondent. Left out: IRV (ambiguous direction, as §7.1 says), Mahalanobis p, and the Spearman–Brown even-odd value. The last two carry the same ranking as D² and raw r, so including them would count those indices twice.
- **Percentile rank** = pandas `rank(method="average", pct=True)` on values oriented so that higher means more careless: the rank divided by the number of respondents with a value. Ties share the average rank. Values lie in (0, 1].
- A respondent's composite is the mean of the ranks they have. Indices missing for them are skipped. No computable index → missing.

### Flag variants
- **`composite_top10`** selects the k = ceil(10% × respondents with a composite) highest scores. Everyone tied with the k-th highest is included, so slightly more than 10% can be selected; ties are never broken arbitrarily. Respondents without a composite are never selected.

### R reference comparison
- The reference calls are chosen to match SurveyDoctor's definitions: `mahad` on complete cases, `psychsyn(resample_na = FALSE)`, and `evenodd` with its Spearman–Brown correction and sign flip undone in the test. The package defaults and how they differ are documented with numbers in `docs/validation.md`.

### Observed on the bfi sample (from running `apply_flags` with default rules)
- 686 of 2,800 respondents (24.5%) trigger at least one rule; 72 trigger two or more; `composite_top10` selects 280.
- Per rule: even-odd 490, person-total 184, Mahalanobis 84, longstring 4. Psychsyn is not applied (one synonym pair at 0.60).
- Even-odd r < 0.30 accounts for most flags. With only 5 scales, each respondent's even-odd r rests on 5 points, so it is noisy. The threshold is unchanged (it is the blueprint default, marked [VERIFY]). The owner may want to review it once the simulation study (Stage 7) shows how this rule performs.

### Follow-up: review the even-odd flag threshold after Stage 7
- The even-odd threshold (raw r < 0.30) will be reviewed after the Stage 7 simulation study. With bfi's 5 scales, each respondent's even-odd correlation rests on only 5 points (one odd-half and one even-half score per scale), so it is noisy. On bfi this rule flags 490 of 2,800 respondents, more than any other rule. Until the review, the blueprint default stays. Owner decision, 6 October 2026.

## Stage 4 — 6 October 2026

### Reliability (`reliability.py`)
- **Results shape.** `reliability(prepared, schema, warnings=None)` returns `{scale name: ScaleReliability}` in schema order. Each `ScaleReliability` holds the items, `n_items`, `n_used`, `n_excluded`, `alpha`, `alpha_ci`, `omega_total`, the one-factor `loadings`, an `item_stats` table (`corrected_item_total`, `alpha_if_deleted`) and `reverse_warnings`. `summary_table` gives one row per scale for the report and API.
- **Listwise deletion per scale.** Each scale uses the respondents who answered all of *its* items, so different scales can have different N. Every exclusion is counted (`n_excluded`) and also added to warnings, as `careless.py` does.
- **Alpha via pingouin, but complete cases are passed in.** `pingouin.cronbach_alpha` computes its CI from the row count *before* its own listwise deletion, so passing incomplete data would give a wrong interval. `cronbach_alpha` therefore refuses missing values; `scale_reliability` removes them first. pingouin rounds the CI bounds to 3 decimals; this is kept (it matches R within 1e-3, see `docs/validation.md`).
- **When alpha is missing (NaN):** fewer than 2 items, fewer than 2 complete respondents, or a total score that never varies. pingouin would otherwise fail with an assertion or divide by zero.
- **Alpha if item deleted** is computed with the same `cronbach_alpha` (pingouin) on the remaining items. It is missing for 2-item scales, where one item would remain.
- **Corrected item-total r** is missing when the item or the rest-score does not vary.
- **Omega conditions.** Besides the blueprint's "at least 3 items", omega is missing (with a warning) if there are not more complete respondents than items, or if an item is constant. Both make the correlation matrix unusable for the factor model.
- **Loadings are flipped to a non-negative sum.** A factor's sign is arbitrary; factor_analyzer returned all-negative loadings for Agreeableness on bfi. Flipping keeps loadings readable in the report and does not change omega. The R reference does the same.
- **Heywood warning.** factor_analyzer keeps uniquenesses at or above 0.005. If an item's uniqueness reaches that bound, a warning says omega may be overstated.
- **Omega uses ψ = 1 − λ²** from the fitted loadings (blueprint formula), not factor_analyzer's separately stored uniquenesses. For one factor they are the same quantity.
- **Reverse warnings are wording, not decisions.** A negative corrected item-total r adds a `ReverseWarning` with a fixed message and nothing else; the data are never changed. Observed limitation: on bfi with *no* reverse items declared, 13 items get the warning — all 7 truly reverse-keyed items plus C2, C3, E3, E4, E5 and O3. When two of five items are mis-keyed, the rest-score is pulled the wrong way and correctly keyed items can look negative too. With the correct reverse items declared, **no** warnings fire on bfi (lowest corrected item-total r: O4, 0.22). Both counts are pinned in `tests/test_reliability.py`.
- **Warning text says "check this question", not "reversed".** BLUEPRINT §7.3 suggests the wording "may be reverse-coded but not declared, or poorly worded". Because the warning also fires on correctly keyed items (above), the message no longer suggests a cause. It reads: "Check this question: it disagrees with the rest of its scale. Item X has a corrected item-total correlation of r with the other items of scale 'S'. SurveyDoctor does not change answers automatically." Owner decision, 6 October 2026. The `ReverseWarning` class and `reverse_warnings` function keep the blueprint's names.
- **Both omega warning paths are tested with realistic data, not mocks.** Two near-identical questions push a uniqueness to factor_analyzer's 0.005 bound and trigger the Heywood warning. Two identical columns (e.g. a question exported twice) make the correlation matrix singular, and factor_analyzer raises `LinAlgError("Singular matrix")`, which becomes a plain-English warning (wording changed in Stage 5, see below).

### Pre-existing doc typo fixed
- `README.md` and note 5 of `docs/verification_log.md` contained a backspace character instead of `\b` in `R-4.6.1\bin`, so the Rscript path displayed as `R-4.6.1in`. Both now read `C:\Program Files\R\R-4.6.1\bin\Rscript.exe`.

## Stage 5 — 6 October 2026

### Follow-up to Stage 4: plain-English omega failure message
- When the one-factor model behind omega fails because the correlation matrix is singular, the warning no longer quotes the library's error text ("Singular matrix"). It now reads: "Two or more questions in scale 'X' have identical or nearly identical answers, so omega could not be calculated." Constant items are ruled out before the fit, so near-duplicate questions are the remaining cause. Any other fitting error gives "Omega was not computed for scale 'X': the one-factor model could not be fitted to its answers." Owner request, 6 October 2026.

### Factor structure (`structure.py`)
- **Results shape.** `structure(prepared, schema, items=None, n_factors=None, warnings=None, pa_iterations=100)` returns a `StructureResults` with `kmo`, `bartlett`, `parallel` and `efa` (each `None` when not computed), plus `alignment` (scale name → `ScaleAlignment`), `n_used`/`n_excluded`, `n_factors`, `n_factors_source` ("parallel analysis" or "user") and `skipped_reason`. `alignment_table` gives one row per scale for the report and API.
- **Listwise deletion over all analysed items.** A respondent with any missing answer among the analysed items is left out of the whole analysis. The count is added to warnings.
- **When nothing is computed** (`skipped_reason`, also added to warnings): fewer than 3 items; no more complete respondents than items; an item with the same answer from everyone; or a singular correlation matrix (smallest eigenvalue < 1e-10). In the singular case, item pairs with |r| ≥ 0.999 are named so the user can find a question exported twice. If no such pair exists, the message points to derived columns such as a total score.
- **Bad user input raises `ValueError`** with a plain-English message. This covers unknown items and an `n_factors` outside 1 to (items − 1). Problems in the data produce warnings instead.
- **Parallel analysis.** `numpy.random.default_rng(42)` generates 100 standard-normal datasets of size n × k. The threshold at each position is `numpy.percentile(..., 95)` (linear interpolation) of the random eigenvalues. Counting stops at the first observed eigenvalue that is not strictly above its threshold. The eigenvalues are those of the Pearson correlation matrix (PCA-style), as the blueprint specifies.
- **If parallel analysis suggests 0 factors** (no eigenvalue beats random data), the EFA is not run and a warning says so. It is also skipped, with a warning, in the practically impossible case where as many factors as items are suggested.
- **The EFA uses `FactorAnalyzer(n_factors, rotation="oblimin", method="minres")`** as specified, with two corrections for factor_analyzer 0.5.1. Both problems were seen on bfi in this session:
  - **Factor correlations (Φ).** After rotation the library sorts factors by variance and reorders the loadings and structure matrix, but not `phi_`. On bfi, `loadings_ @ phi_` differed from `structure_` by up to 0.39. Φ is therefore recovered exactly from the library's own matrices: structure = LΦ, solved by least squares, with a residual of about 1e-15. The result matches `psych::fa`'s Phi (see `docs/validation.md`). The blueprint's fallback ("compute from rotated scores") was not needed.
  - **Communalities.** The library's `get_communalities()` sums squared pattern loadings, which is only correct for orthogonal rotations. On bfi it gave 0.27 for A1 instead of 0.20. Communalities are computed as diag(LΦLᵀ) instead. These equal the unrotated communalities to 4e-16 and match `psych::fa`.
- **A one-factor EFA** is allowed, although a single factor cannot be rotated. Φ is then [[1]], and the loadings are signed to a positive sum, as in `reliability.py`.
- **Heywood warning.** A warning names any item whose communality reaches 1 − 0.005 (factor_analyzer's bound on uniqueness).
- **Loading flags.** An item's primary factor is the one with its largest |loading|. Weak: largest |loading| < 0.30. Cross-loading: second-largest |loading| ≥ 0.30. With an oblique rotation these are pattern loadings.
- **Scale alignment.** A scale's factor is the most common primary factor among its analysed items. A tie goes to the factor with the larger sum of |loadings| over the scale's items. `shared_with` lists other scales that ended up on the same factor, the clearest sign that the data do not separate two intended scales. Scales with fewer than 2 analysed items are skipped.
- **Factor matching** (`factor_matching`, `match_factors`, `match_factor_correlations`) lives in `structure.py` rather than only in the tests, so later stages can reuse it. It applies `linear_sum_assignment` to the absolute correlations between loading columns, then fixes signs (BLUEPRINT §8.2). Pairs are returned in the reference's factor order.
- **Warnings** are added in this order: the Pearson note (always), excluded respondents, skipped analysis, small sample (N < 200 or fewer than 5 per item), KMO < 0.60, no factors suggested, EFA fit failure, Heywood case.
- **`kmo()` silences one factor_analyzer warning.** With many items the covariance determinant is tiny even when the matrix is fine, so the library warns that it used a pseudo-inverse. For a non-singular matrix that is identical to the inverse. Real singularity is caught before KMO is computed.

### R reference comparison
- `validation/reference_structure.R` runs `psych::KMO`, `psych::cortest.bartlett`, `eigen(cor(x))` and `psych::fa(nfactors = 5, rotate = "oblimin", fm = "minres")` on the same complete cases of the reverse-scored items.
- **Tolerances.** KMO, Bartlett and loadings use the §8.2 values. Per-item KMO uses the overall KMO tolerance. Communalities and factor correlations come from the same fitted solution as the loadings, so they use the loadings' tolerance (0.02), as Stage 4 did for the one-factor loadings. Eigenvalues are not in §8.2; they are compared at 1e-6 because they are plain linear algebra.
- The reference test fixes the EFA at 5 factors (`n_factors` from the fixture), so the comparison does not depend on parallel analysis.
- **Parallel analysis is compared with `psych::fa.parallel` (owner request, Stage 5 follow-up).** §8.2 lists no reference for it. psych is given the correlation matrix and `n.obs`, so it simulates standard-normal data, which is SurveyDoctor's method. Given raw data, it would resample the observed data instead. Settings: `fa = "pc"`, `n.iter = 100`, `quant = 0.95`, `set.seed(42)`. R and numpy produce different random numbers, so only the suggested number of components is compared, and it must match exactly. On bfi both suggest 5.
- **Evidence for the two factor_analyzer problems** is reproducible with `python validation/factor_analyzer_issues.py`. The script prints the library's raw `phi_` and `get_communalities()` next to psych's and SurveyDoctor's values. Its output is copied into `docs/validation.md`.

### Observed on the bfi sample (from running `structure` with defaults)
- 2,436 of 2,800 respondents answered all 25 items; 364 were left out.
- Overall KMO 0.849. Bartlett χ² = 18,146.07 (df = 300, p < 0.001).
- Parallel analysis suggests **5** factors: the 5th eigenvalue is 1.548 against a threshold of 1.116, and the 6th is 1.074 against 1.100. Kaiser's rule would say 6.
- With 5 factors, all 25 items have their primary loading on their own scale's factor. Each of the five scales has its own factor with a 100% match, and no item is weak. Three items cross-load (second |loading| ≥ 0.30): E3 (also on the Openness factor), N4 (also on the Extraversion factor, negatively) and O4 (also on the Extraversion factor, negatively).

## Stage 6 — 26 October 2026

### Sensitivity analysis (`power.py`)
- **Functions as specified in BLUEPRINT §7.5:** `min_d_two_groups(n1, n2)`, `min_r_correlation(n)` and `min_f_anova(n_total, k_groups)`, each with `alpha=0.05` and `power=0.80` as configurable defaults. Each returns a `SensitivityResult` with the effect measure, the minimum effect, a benchmark label, the inputs and the benchmark caveat.
- **Benchmark labels.** The minimum effect is placed between Cohen's benchmarks: "below small", "small to medium", "medium to large" or "large or above". Benchmarks: d 0.2/0.5/0.8, r 0.1/0.3/0.5, f 0.10/0.25/0.40. A value exactly at a benchmark counts as reaching it. Ranges are used rather than one word, because a minimum effect of 0.45 is neither "small" nor "medium". Every result carries the caveat that the benchmarks are rough.
- **ANOVA solver fallback.** statsmodels 0.15.0's `FTestAnovaPower().solve_power` (marked "experimental" in its source) only searches f in (1e-8, 1). When the answer is above 1 (for example N = 12 with 3 groups), it raises `ValueError`. SurveyDoctor then solves the same equation, `FTestAnovaPower().power(f, ...) = power`, with `scipy.optimize.brentq` over (1e-8, 100). The statistics still come from statsmodels; only the search range is wider. A test confirms that statsmodels fails on this case and that the fallback reaches 80% power.
- **Input checks raise `ValueError`** in plain English: each group needs at least 2 respondents (t-test); a correlation needs at least 4 (so that n − 3 > 0); an ANOVA needs at least 2 groups and more respondents than groups; alpha and power must lie in (0, 1) with power > alpha.
- **`sample_sensitivity(n_total, k_groups=3)`** returns the three results for one sample, for the report (BLUEPRINT §7.9, section 6) and later the pipeline. The two groups are split as evenly as possible (n // 2 and the rest), which gives the most sensitive case; unequal groups detect less. The blueprint does not set a number of ANOVA groups for the report, so the default is 3, and the caller can change it. Recorded here as a simplest-option choice.
- **No post-hoc power.** No function takes an observed effect.
- **G*Power cases** were chosen by Claude Code (inputs only) and are listed in `docs/gpower_cases.md`. Two t-tests (equal and unequal groups), one correlation, and two ANOVAs, one of them small enough to exercise the fallback. The owner ran them in G*Power 3.1.9.7 on 26 October 2026, and the values are in `tests/fixtures/gpower_reference.json`. All 5 match within 0.01 (see `docs/validation.md`).

### Observed on the bfi sample size (from running `sample_sensitivity(2436, 3)`)
- With 2,436 respondents (the complete cases used in Stage 5): two groups of 1,218 detect d = 0.1136, a correlation of r = 0.0567, and a 3-group ANOVA f = 0.0629, all "below small".

## Stage 7 — 26 October 2026

### Simulation study (`evaluation/simulate.py`, `evaluation/run_simulation.py`)
- **Base data.** bfi respondents who answered all 25 items (2,436), with raw (not reverse-scored) answers, because a careless respondent types raw answers. Contaminated data goes through the app's own `prepare_data` → `compute_indices` → `apply_flags` / `composite_score`, so reverse scoring and every index are exactly as in the app.
- **Number replaced:** rate × n rounded half up (122, 244 and 487 respondents at 5%, 10% and 20%).
- **Seeds.** Each run uses `numpy.random.default_rng(seed)`, seeds 0–19. The rows are chosen first, then the careless answers are generated from the same generator. For a given seed and rate, every pattern replaces the same respondents, so patterns are compared on the same rows.
- **Pattern details not fixed by the blueprint:** `patterned` cycles through min…max in questionnaire order, starting at a random answer; `partial` keeps the first floor(k/2) items (12 of 25) and randomises the other 13; `midpoint` on bfi's 6-point scale is 3 or 4 (random per respondent, constant across items).
- **Measures.** ROC-AUC and PR-AUC for the composite and each index in `COMPOSITE_INDICES` that was computed in that run. PR-AUC is scikit-learn's `average_precision_score`. IRV is not evaluated (no single careless direction). Recall and precision are reported for the default `flagged` rule, as specified.
- **Added beyond §7.7: recall and precision of each rule on its own.** This answers the Stage 3 follow-up on the even-odd threshold. It reuses the per-rule columns `apply_flags` already returns.
- **Indices that cannot be computed for a respondent** (e.g. person-total for a straightliner, whose answers have no variance) are ranked as least suspicious for that index, because in the app that index cannot flag them. The share of careless respondents affected is reported in the CSV (`missing_careless`) and in the summary. The alternative, dropping those rows, would remove exactly the careless respondents and make the score look better than it is.
- **An index computed in only some runs** is evaluated only in those runs, and the summary says where. On bfi this applies to psychometric synonyms: only straightliners at 10% and 20% push 3 or more item pairs above r = 0.60 (40 of 300 runs).
- **Outputs.** `results/simulation_results.csv` holds one row per run and measure. `results/simulation_summary.md` is built from those rows only, as mean ± SD (ddof = 1). `--reps` can reduce repetitions (BLUEPRINT §9 slip rule), and the summary states the number used. The full run (300 simulations) took about 3 minutes on the owner's laptop. A second run gave identical numbers.

### Findings from the simulation that need an owner decision
All numbers are from `results/simulation_summary.md`.
- **The composite score is weak against straightlining, midpoint and patterned responding.**
  - **Straightlining:** ROC-AUC 0.717 / 0.632 / 0.571 at 5% / 10% / 20%. Longstring alone reaches 0.999.
  - **Midpoint:** 0.58.
  - **Patterned:** falls to 0.512 at 20%.
  - **Random:** strong (ROC-AUC about 0.91).
  - **Why:** the composite averages percentile ranks, and each pattern is caught by one or two indices but rated *less* suspicious than average by others. Mahalanobis rates midpoint answers as typical (ROC-AUC ≤ 0.005), and straightliners' person-total cannot be computed. The average dilutes the index that works.
  - **Not changed:** BLUEPRINT §7.2 defines the composite as the mean of percentile ranks. One possible alternative is the maximum rank across indices. The composite also drives the `composite_top10` robustness variant (Stage 9).
- **Mahalanobis misses straightliners and midpoint responders, and is masked at high contamination.** Straightliners on 3, 4 or 5 have a smaller D² than a typical attentive respondent, even with the uncontaminated covariance (D² 9.1, 4.4 and 16.7 against a median of 22.4, checked in this session). As contamination grows, careless rows also inflate the covariance. The Mahalanobis rule's recall for random responders falls from 0.639 at 5% to 0.197 at 20%. This is known behaviour of the index. It is reported, not changed.
- **Even-odd threshold (Stage 3 follow-up).** At 5% contamination, the even-odd rule catches 69% of random and 50% of patterned responders, but only 18% and 14% of the respondents it flags are careless, about the same precision as the combined flag rule (0.17). With 5 scales, its r rests on 5 points and fires on many attentive respondents. It never catches straightliners or midpoint responders, which longstring covers. Whether to lower the 0.30 threshold, keep it, or require 2 rules is the owner's decision. The simulation only shows the trade-off at the current threshold.
- **The default flag rule (any rule fires)** has high recall (0.92 for random, 1.00 for straightline and midpoint, 0.58 for partial at 5%), but low precision at low contamination (0.12–0.18 at 5%). Most flags then fall on base respondents. Some of those may be genuinely careless (see the limitation in the summary), but the even-odd rule alone fired on 490 of 2,800 clean bfi respondents in Stage 3.

### Owner decisions on the Stage 7 findings (26 October 2026)
- **Composite score: kept as specified** (mean of percentile ranks, BLUEPRINT §7.2). Its weakness against straightlining, midpoint and patterned responding is documented rather than fixed. The report (Stage 10) and README (Stage 15) must state it, using the numbers in `results/simulation_summary.md`, and say that longstring is the index that catches straightlining.
- **Even-odd threshold: decision postponed.** The 0.30 default stays, and the Stage 3 follow-up remains open. The simulation evidence above is the input for that later decision.

## Stage 8 — 27 October 2026

### Data
- **Downloaded by Claude Code at the owner's request.** BLUEPRINT §5.2 says the owner downloads DASS by hand. Source: `DASS_data_21.02.19.zip` (7,129,804 bytes) from https://openpsychometrics.org/_rawdata/, unzipped into `backend/data/raw/dass/` (gitignored, never committed). Windows' TLS revocation check could not reach its server, so `curl --ssl-no-revoke` was used; the certificate itself was still verified.
- **Contents (from the file, this session).** 39,775 rows, tab-separated. All 42 answers are 1–4, with no missing values. Every respondent's positions Q1I–Q42I are a permutation of 1–42. The per-item times sum to a median of 202 s.
- **Items were shown in a different random order to each respondent** (codebook: "Each item was presented one at a time in a random order for each new participant"; positions in Q#I). The blueprint did not anticipate this.

### Proxy evaluation (`evaluation/run_proxy_eval.py`)
- **Schema built in code** (`dass_schema()`): items Q1A–Q42A in item-number order, scale 1–4, no reverse items, and the §5.2 scales. The scale mapping matches the official DASS scoring template; see `verification_log.md`, note 8. A row-number `id` column is added.
- **Longstring in presentation order.** Because the items were shuffled, a run of identical answers in item-number order is not what the respondent typed in a row. Longstring is therefore computed with the app's own `careless.longstring` on each respondent's answers rearranged by Q#I. The composite and flags are then computed from that longstring (`simulate.evaluate_indices`, split out of `evaluate` for this purpose; the simulation results are byte-for-byte unchanged).
  - In practice it makes almost no difference here: ROC-AUC 0.508 in presentation order vs 0.506 in item order, both medians 5.
  - The other indices do not depend on the order in which items were shown.
- **Response time:** duration = sum of Q1E–Q42E / 1000 (seconds), as §7.8 specifies. A respondent with any missing item time gets no duration (none here). `seconds_per_item` and its rule (< 2 s) therefore apply.
- **Metrics:** the same functions as the simulation, so ROC-AUC, PR-AUC, recall and precision are computed identically. Indices that cannot be computed for a respondent are ranked as least suspicious. Each rule is also reported on its own.
- **Not added:** confidence intervals (N = 39,775 makes them very narrow) and alternative proxy definitions (see the exploratory check below).

### Results (from `results/proxy_eval_summary.md`)
- Proxy base rate: 5,192 of 39,775 (13.1%) claimed at least one fake word.
- **Agreement is close to chance.** ROC-AUC: composite 0.537, longstring 0.508, Mahalanobis 0.499, even-odd 0.481, psychometric synonyms 0.467, person-total 0.541, seconds per item 0.589. Composite PR-AUC is 0.150, against a chance level of 0.131.
- **Default flag rule:** recall 0.479, precision 0.135 (chance 0.131), with 46.3% of all respondents flagged. The even-odd and psychometric-synonym rules each flag over 22% of respondents.

### Exploratory check (run in this session, not part of the script's output)
These checks were run to rule out a bug before reporting the near-chance result. The code was a one-off `python -c` run, using the same functions.
- The presentation-order rearrangement matches a by-hand rearrangement of respondent 1.
- **The proxy looks like overclaiming rather than inattention.**
  - Proxy-positive respondents also tick more *real* words (mean 8.87 vs 6.64 of 13).
  - Native English speakers claim fake words about twice as often (19.0% vs 9.7%; `engnat` 1 vs 2).
  - Proxy-positive respondents are only slightly faster (median 4.29 vs 4.90 s per item).
- **Stricter proxies agree a little more, but remain weak.** Composite ROC-AUC:
  - ≥ 2 fake words: 0.569 (n = 1,148);
  - all 3 fake words: 0.570 (n = 326);
  - ticked all 16 words: 0.636 (n = 116).
  - Seconds per item is the best single index for every definition (0.589–0.675).
- **Reading.** On this dataset, SurveyDoctor's indices and the fake-word proxy measure largely different things. This does not show that the indices fail. The simulation (Stage 7) shows they detect the patterns they target. It does show that overclaiming on a vocabulary check is not a good stand-in for the response patterns these indices detect. The README must report these numbers as they are (BLUEPRINT §5.2: "agreement with a validity proxy", not "accuracy").

### Follow-ups for the owner
- **Randomised item order in user surveys.** The app's longstring assumes every respondent saw the items in schema order, as the schema docstring says. If a user's survey shuffled the items, longstring is computed on the wrong sequence. Consider a limitation sentence in the report (Stage 10) or a schema option. Not changed now.
- **Licence of the DASS data** is not stated on the raw-data page or in the codebook (see `verification_log.md`, item 6).

## Stage 9 — 27 October 2026

### Robustness (`robustness.py`)
- **Declared analysis** as frozen dataclasses: `GroupComparison(scale, group_column, group_a, group_b)` and `Correlation(scale_x, scale_y)`. The group estimate is mean(A) − mean(B), so its sign depends on which group the user names first.
- **Statistics from SciPy**, checked against hand formulas in this session:
  - Welch: `ttest_ind(equal_var=False)` and its `confidence_interval(0.95)`, which matches the Welch–Satterthwaite formula exactly;
  - `mannwhitneyu(alternative="two-sided")`;
  - `pearsonr` and its `confidence_interval(0.95)`, which is the Fisher-z interval;
  - `spearmanr`.
  - Cohen's d (pooled SD) is a one-line formula, as in §7.6.
- **Scale scores** use `io.scale_scores` (mean of scored items, at least 80% answered), computed once on all respondents and then subset per variant. Respondents without the needed score(s) are left out of every variant, and the count goes to warnings.
- **Group values** match as numbers when both sides are numeric (so `1`, `1.0` and `"1"` match bfi's gender codes), otherwise as trimmed text. Matching is case-sensitive.
- **Bad input raises `ValueError`** before any computation, in plain English. This covers an unknown scale, the same scale twice, a group column that does not exist or was excluded as personal, two identical group values, and a group value nobody has.
- **A variant that cannot be computed** (fewer than 2 per group, fewer than 4 for a correlation, or all scores identical) gets NaN values and a note. It is left out of the verdict and named in warnings. If the all-respondents result cannot be computed, the verdict is `None`.
- **Variant order** is "all" followed by the order of `flag_variants` (any_rule, two_rules, composite_top10).

### Verdict: deviation from the literal §7.6 wording (owner to confirm)
- §7.6 says "Direction changes → unstable". Read literally, a non-significant estimate whose sign flips by chance (or that becomes exactly 0) would get the strongest warning. A unit test on constructed data showed exactly this. Once the flagged respondents were removed, the difference was exactly 0. The literal rule said "unstable", although the result had only lost significance.
- **Implemented rule:**
  - "unstable" when the all-respondents result and a variant are **both significant and in opposite directions**;
  - "sensitive" when significance changes in any variant;
  - otherwise "stable".
  - A sign change between non-significant estimates does not count. Tests pin each case.
- If the owner prefers the literal rule, change the `flipped` condition in `robustness.verdict` and its tests.

### Pipeline (`pipeline.py`)
- **`run_pipeline(df, schema, *, rules, n_factors, analysis, pa_iterations)`** takes the loaded CSV (`io.load_csv`) and returns `Results`. Order: prepare data, then indices, flags, composite and variants, then reliability, structure, sensitivity and robustness. Every module appends to one `warnings` list, in that order.
- **`Results` fields:** `schema`, `prepared`, `overview`, `issues`, `indices`, `flags`, `composite`, `variants`, `reliability`, `structure`, `sensitivity`, `robustness` (None if no analysis was declared) and `warnings`. `Overview` holds the headline counts (respondents, items, scales, flagged by ≥ 1 and ≥ 2 rules). fsQCA fields will be added in Stage 10B.
- **The declared analysis is checked right after data preparation**, so a typo fails fast, before the slow steps.
- **Sample sensitivity uses the number of analysed respondents** (everyone with at least one valid answer: 2,800 on bfi), with the two groups split evenly and 3 ANOVA groups (`power.sample_sensitivity` defaults). With fewer than 4 respondents it is skipped, with a warning.
- **The convenience-sample warning and other templated limitations** belong to `text.py` (Stage 10), not to the pipeline.

### Owner check script
- **`scripts/robustness_bfi.py`** (not in the §4 tree) runs the pipeline with the gender comparison (1 vs 2) on each bfi scale, or one with `--scale`, and prints the variant table and verdict. It uses 20 parallel-analysis iterations, which affect only the structure section.

### Observed on bfi (from running `scripts/robustness_bfi.py` and the pipeline in this session)
- The pipeline on bfi takes about 0.3 s with 100 parallel-analysis iterations.
- **Gender 1 (male) minus 2 (female)** is significant in every variant for all five scales, so all five are "stable". All-respondents differences (d):
  - Agreeableness −0.395 (d −0.450);
  - Conscientiousness −0.189 (−0.199);
  - Extraversion −0.238 (−0.225);
  - Neuroticism −0.315 (−0.266);
  - Openness +0.100 (+0.124).
- Excluded per variant: any_rule 686, two_rules 72, composite_top10 280.

## Stage 10 — 27 October 2026

### Design plan and approval
- **`docs/design.md`** was written first and approved by the owner before any styling code. Decisions: IBM Plex, the verdict rules in design.md §5, the palette, and no dark mode in v1. The frontend-design skill was not installed (CLAUDE.md says "if installed"), so the plan was written directly from the BLUEPRINT §7.13 brief.
- **Contrast and colour-blind checks were computed, not estimated.** All text colours pass WCAG AA (lowest: Slate on Mist, 4.54). The chart colours (Signal `#1F5F99`, Copper `#C2581F`) pass the palette validator: colour-blind separation ΔE 19.6 and normal-vision ΔE 28.1.

### Fonts (owner-approved dependency)
- **Source:** IBM Plex from IBM's npm packages `@ibm/plex-sans@1.1.0` and `@ibm/plex-mono@1.1.0` (via cdn.jsdelivr.net), SIL Open Font Licence 1.1. The licence is saved next to the files in `surveydoctor/templates/fonts/LICENSE.txt`; the Sans and Mono licence files were identical.
- **Embedded in the report** (base64 WOFF2, no external requests): Plex Sans Regular and SemiBold, and Plex Mono Regular, 176 KB in total. The "complete" files were used rather than the Latin-only subsets, because the report uses α, ω, χ², ≥ and similar symbols.
- **Charts:** matplotlib cannot read WOFF2, and converting WOFF2 needs the `brotli` package (not installed). So `IBMPlexSans-Regular.ttf` was produced once from IBM's WOFF (v1) file with fontTools, which matplotlib already installs. Only that TTF is used, for chart text. Chart titles are HTML text, so no bold TTF is needed.

### Report modules
- **`text.py`** holds every sentence template and the approved verdict logic. Each template takes computed values only. `overall_verdict` returns the worst check status. Checks that did not run are "not checked", are named in the sentence, and never make the headline claim more than what ran.
- **Reliability "Review"** also triggers when alpha cannot be computed for a scale, or when an item looks reverse-worded (design.md §5: "no reverse-item warnings").
- **`charts.py`:** composite histogram and scree plot as 2× PNG (200 dpi, 6.8 × 3.0 in), each with alt text built from the plotted numbers. The design tokens live in `charts.TOKENS` and are reused for the report's CSS variables, so there is one source of colours.
- **`report.py` + `templates/report.html.j2`:** the report computes no statistics. Jinja2 autoescaping is on, because column names, group values, IDs and the file name come from the user's CSV; a test checks that `<script>` in an ID is escaped. Status icons are inline SVG, because Plex has no ✓, ⚠ or ✕ and fallback fonts drew them inconsistently. "fsQCA" will become section 8 in Stage 10B; until then Limitations is 8 and Methods 9.
- **The report shows the flag rules actually used.** `Results` gained a `rules` field (defaults merged with any user settings, validated before the slow steps).
- **Data checks** group the per-column issues (blank answers, invalid answers) into one row each, with the columns and counts listed, instead of 24 near-identical rows on bfi.
- **The flagged-respondents table** shows the top 50 by number of rules, then by composite score, with reasons. The full list belongs in the flags CSV (Stage 11).
- **Formatting:** `text.fmt` never prints "-0.00". In flag reasons, `flagging._format_r` shows three decimals when two would round a non-zero r to ±0.00, so "r = -0.003 (threshold < 0.00)" does not read as "0.00 < 0.00".
- **Limitations** include the owner's Stage 7 decision (the composite is weak against straightlining and midpoint responding, and longstring catches those) and the Stage 8 follow-up (shuffled question order and longstring).
- **References** are labelled "verify before citing" (§7.9). They were written from memory.

### Checked by rendering (this session)
- The bfi report was rendered with headless Microsoft Edge and inspected at 800 px, and inside a 375 px frame. Headless Edge will not lay out narrower than 496 px, so a frame gives a true phone viewport.
- **Fixed after inspection:**
  - the loadings and robustness tables overflowed (the last column was cut off), now shorter headers and compact tables;
  - the ✓ icon looked like √, now inline SVG;
  - "-0.00" values.
- **Printed to PDF with Edge:** A4 pages (595 × 842 pt), 10 pages for bfi.
- **`scripts/report_bfi.py`** writes `backend/reports/bfi_report.html` (gitignored) for the owner's check.

### Observed on bfi
- The verdict is "Review before drawing conclusions":
  - careless responding is Review (72 respondents flagged by two or more rules);
  - reliability is Review (Openness alpha 0.60);
  - factor structure is Clear (KMO 0.85, every scale has its own factor);
  - robustness is Clear (the gender difference in Neuroticism is stable).
- The report is 382 KB and renders in about 0.5 s.

## Stage 10A — 27 October 2026

### fsQCA part 1 (`fsqca.py`): calibration and necessity
- **No Python library** is listed for fsQCA (BLUEPRINT §7.14), so calibration and necessity are implemented in `fsqca.py` with NumPy and pandas, and checked against R's `QCA` 3.25 (installed for the owner on 27 October 2026 from CRAN).
- **Calibration matches `QCA::calibrate(type = "fuzzy", method = "direct", logistic = TRUE)`.** Read from the package source in this session:
  - membership = 1 / (1 + exp(−(x − c) · ln(idm/(1 − idm)) / d)), with d = full − c above the crossover and d = c − non below it;
  - `idm = 0.95`, so the outer anchors map to exactly 0.95 and 0.05, not Ragin's ±3 log-odds (0.953 and 0.047);
  - scores beyond the outer anchors are not clamped.
- **Anchors** are (full membership, crossover, full non-membership), with membership rising with the score; decreasing calibration is not offered.
  - Defaults: the 95th, 50th and 5th percentiles of the analysed respondents' scores, using numpy's linear percentile, which is the same as R's `quantile(type = 7)`.
  - Scale-point anchors can be set per scale. Scales without them use the percentile defaults.
  - **Bad user anchors raise `ValueError`:** out of order, off the answer scale, the wrong count, or for a scale not in the analysis.
  - **Tied percentile anchors** (many respondents with the same score) are a data problem, not user error. The analysis is then skipped with a plain-English reason suggesting scale-point anchors, following `structure.py`'s convention.
- **Cases at exactly 0.5 follow R's `QCA` convention**, read from `QCA::truthTable`'s source and confirmed with a small experiment in this session:
  - such cases count fully in the consistency, coverage and PRI sums;
  - they belong to no truth-table row and are left out of every row's case count and case list;
  - `QCA` warns about them ("Fuzzy causal conditions should not have values of 0.5 in the data").
  - SurveyDoctor counts respondents at exactly 0.5 in at least one condition (`n_at_crossover`) and warns in plain English. Their effect on the truth table is implemented in Stage 10B. In the experiment (6 cases, one with A = 0.5), the rows held 5 cases. Row ~A·B's consistency was 0.75, which only comes out if the 0.5 case is included (0.667 without it).
- **Necessity**, for each condition and its negation 1 − X:
  - consistency = Σmin(X,Y)/ΣY;
  - coverage = Σmin(X,Y)/ΣX;
  - relevance of necessity = Σ(1 − X)/Σ(1 − min(X,Y)), the formula `QCA::pof` reports as RoN, matched to 1e-14.
  - A zero denominator gives NaN. "Passes" means consistency ≥ the threshold (default 0.90, [VERIFY] item 16), inclusive.
- **Scale scores and respondents:** `io.scale_scores` (mean of scored items, at least 80% answered), with listwise deletion over the scales in the analysis. The count left out goes to warnings.
- **Not yet in `Results`, the pipeline or the report.** BLUEPRINT §7.14 puts that in Stage 10B, together with the truth table.

### Bug found and fixed before commit
- The first version of `calibrate` used d = non − c below the crossover. That is negative, so the sign flipped and every score below the crossover got membership above 0.5.
- It was caught by a sanity check in this session: every negated condition had coverage and relevance of exactly 1.0000. Checking by hand showed all memberships were at least 0.5.
- The fix uses d = c − non. `test_calibrate_symmetric_anchors_by_hand` and the R reference test both pin the correct values.

### Observed on bfi (conditions A, C, E, O; outcome N; default anchors; this session)
- 2,782 of 2,800 respondents used; 18 left out.
- **Anchors (95th / 50th / 5th percentiles):**

| Scale | Full | Crossover | Non |
|---|---|---|---|
| Agreeableness | 6.0 | 4.8 | 3.0 |
| Conscientiousness | 5.7425 | 4.4 | 2.6 |
| Extraversion | 5.8 | 4.2 | 2.2 |
| Openness | 5.8 | 4.6 | 3.2 |
| Neuroticism | 5.2 | 3.0 | 1.25 |

- **No condition or negation passes the 0.90 necessity threshold.** Consistency ranges from 0.594 (Conscientiousness) to 0.702 (~Conscientiousness).

### Finding for the owner: many respondents sit exactly at the crossover
- **792 of 2,782 bfi respondents (28%)** have a membership of exactly 0.5 in at least one condition. Scale scores are means of 5 items (steps of 0.2), and the median crossover is itself a common score.
- Under the `QCA` convention, these respondents would belong to no truth-table row in Stage 10B, so about a quarter of the sample would be missing from the case counts.
- **Common practice is to move the crossover slightly off the observed values** (for example, +0.001), or to choose scale-point anchors between possible scores. This is a methodological choice for the owner and the supervisor before Stage 10B. Nothing is changed automatically; the report will state the count.

## Stage 10B — 28 October 2026

### fsQCA part 2 (`fsqca.py`): truth table, minimisation, robustness, calibration sensitivity
- **Truth table follows `QCA::truthTable`**, read from its source in this session:
  - rows are numbered 1..2^k with the first condition as the most significant bit, as in `QCA`;
  - a case's row is where its membership is above 0.5 in every condition or its negation. Cases with any condition at exactly 0.5 are in no row (row 0) but count in the consistency and PRI sums (the Stage 10A convention, verification item 18);
  - outcome "?" (logical remainder) if a row has fewer cases than the frequency threshold, otherwise "1" if raw consistency and PRI both reach their thresholds, else "0";
  - thresholds are compared like `admisc::agteb`: a value counts as reaching a threshold when value + 1.49e-8 > threshold, so a consistency that is 0.8 up to rounding passes.
- **Defaults: frequency 1, consistency 0.80, PRI 0.70** (BLUEPRINT §7.14, still [VERIFY] item 17). These are not `QCA`'s own defaults (`incl.cut = 1`, `pri.cut = 0`), so the R reference script passes them explicitly. All three are configurable in `FsqcaSpec` and checked: frequency a whole number of at least 1, consistency above 0.5 and at most 1, PRI between 0 and 1.
- **Minimisation:**
  - prime implicants by Quine–McCluskey (merge terms that differ in one condition);
  - complex solution: only rows with outcome 1; parsimonious: logical remainders as "don't care";
  - the prime-implicant chart is solved exactly by a depth-first search that returns **every cover with the minimum number of paths**. That is what `QCA::minimize` reports as M1, M2, … with its default `all.sol = FALSE`. Checked on 12 reference cases, including ones with 2, 3, 4 and 8 models.
  - A parsimonious path with no conditions (every combination counts as sufficient) is written "1". `QCA` stops with an error in that case instead.
- **Fit measures** (path consistency, raw coverage, unique coverage; model consistency and coverage) as in `QCA::minimize`. Unique coverage is computed **within each model** (the per-model "(M1)", "(M2)" columns that `QCA` prints).
  - **Difference from `QCA`:** for a model with a single path, `QCA` leaves unique coverage empty. SurveyDoctor reports it, and it equals the path's raw coverage. The reference test checks this.
- **No solution:** when no row has outcome 1, both solutions are empty, the warnings say so, and the report says "there is no solution". `QCA::minimize` stops with "None of the values in OUT is explained" in that case.
- **Robustness (flag variants):** reruns without each of the three flag variants (§7.2). The anchors from the full fsQCA sample stay fixed in scale points, so each respondent keeps the same memberships; only the set of respondents changes.
- **Calibration sensitivity:** three reruns on every respondent, each moving every scale at once (owner and supervisor to confirm, [VERIFY] item 20):
  - "crossover lower": percentile scales at the 45th percentile, scale-point scales 0.5 points lower;
  - "crossover higher": 55th percentile, or 0.5 points higher;
  - "outer anchors closer": 90th and 10th percentiles, or both outer anchors 0.5 points inward.
  - The blueprint's "each anchor moved by ±0.5" was read as these three shifts, parallel to the percentile shifts. Moving the outer anchors outward was left out because it can go beyond the answer scale. A shift that puts a scale's anchors out of order is skipped and reported, not forced.
  - The outcome scale is shifted too, since its membership is also calibrated.
- **Comparison and verdict.** Paths are compared as expressions across all models of each solution (complex and parsimonious separately): kept, missing or new. Verdict:
  1. "no solution" if no row has outcome 1 in the main run or in any rerun, naming those runs. It takes precedence, because there is nothing to compare there;
  2. otherwise "changed" if any path is missing or new in any rerun, naming those reruns;
  3. otherwise "same".
  - Skipped reruns are listed but not counted; if every rerun is skipped, there is no verdict.
  - The robustness verdict always carries the §7.6 caveat. The calibration verdict carries its own fixed sentence: "This shows sensitivity to the calibration anchors. It does not show which anchors are right."
- **Report (section 8 fsQCA):** anchors (with the shifted anchors alongside), necessity table, observed truth-table rows (remainders counted, not listed), solutions with fit, and one table per check plus a path-by-run table with kept, missing or new. Limitations and Methods move to sections 9 and 10, as in §7.9. The three fsQCA limitations are added whenever the fsQCA ran.
  - **Not in the verdict band or the summary figures.** design.md §5 defines no fsQCA status, so adding a chip would change the approved design. The section's notes use "No concerns" (same), "Review" (changed, or a rerun loses the solution) and "Not checked" (no solution on all respondents). **Owner to decide** whether fsQCA should get a chip.
- **Pipeline:** `run_pipeline(..., fsqca_spec=...)` checks the spec before any slow step and passes the flag variants. The fsQCA takes about 0.3 seconds on bfi (main run plus six reruns).
- **R reference cases for minimisation.** The blueprint's reference case (bfi, default thresholds) has no row with outcome 1, so it cannot test minimisation. `validation/reference_fsqca.R` therefore adds: the same bfi memberships with PRI 0.55; `QCA`'s example data `LF` (Ragin's Lipset data) and `CVF` (Cebotari and Vink) at consistency 0.8 or 0.85 and PRI 0; and eight random fuzzy data sets with fixed seeds. These are technical checks of the calculations, not findings.

### Observed on bfi (conditions A, C, E, O; outcome N; default anchors; this session)
- **Default thresholds: no solution.** All 16 rows are observed, but none has outcome 1: raw consistency is 0.71 to 0.87, PRI only 0.34 to 0.65 (all below 0.70). 1,990 respondents are in a row; the other 792 sit at exactly 0.5. The same holds in every flag variant and every anchor shift, so both checks report "no solution on all respondents".
- **With PRI 0.55** (owner exploration: `python scripts/report_bfi.py --pri 0.55`): 6 rows have outcome 1, and both solutions are ~Agreeableness·~Conscientiousness + ~Conscientiousness·~Extraversion (consistency 0.766, coverage 0.624).
  - Robustness: **no solution** without the respondents flagged by any rule; unchanged without those flagged by two or more rules; without the top 10% composite, the two paths are replaced by ~A·~C·~E.
  - Calibration: **changed** with the crossover lower (path ~A·~E added) and higher (replaced by ~A·~C·~E); unchanged with the outer anchors closer.
- The 0.5 question from Stage 10A is still open. The truth table follows the `QCA` convention, so 28% of bfi respondents are in no row. Moving the crossover off the observed scores remains an owner and supervisor decision.

## Stage 11 — 31 October 2026

### API shape (`backend/api/`)
- **Settings travel as JSON text in form fields.** A file upload is a multipart form, which cannot also carry a JSON body. So `/api/analyze` and the other POST endpoints take `file` (the CSV) plus form fields: `schema`, and optionally `rules`, `n_factors`, `analysis` and `fsqca`. Each structured field holds JSON text. The JSON shapes are published in `/openapi.json` (`SurveySchemaModel`, `GroupComparisonModel`, `CorrelationModel`, `FsqcaSpecModel`), so the website's generated types cover them.
- **One extra file, `api/convert.py`**, turns `Results` into the response models. BLUEPRINT §4 lists only `main.py`, `models.py` and `errors.py`; the conversion code is long enough to deserve its own file. It copies values and fills the `text.py` sentence templates, so the website and the HTML report use the same numbers and wording. It computes no statistics.
- **`/api/analyze` returns the verdict band and the templated sentences** (summary, careless, alpha per scale, structure, sensitivity, fsQCA), plus the limitations. The frontend computes nothing (§7.12), so it cannot work these out itself.
- **`/api/robustness` also takes optional `rules` and `n_factors`**, and returns the verdict band updated with the robustness result, next to the variant table. The verdict band depends on the factor structure, so sending the same settings as to `/api/analyze` keeps the two consistent. §7.11 lists only "CSV + schema + analysis spec"; the extra fields are optional.
- **The composite histogram comes from the backend**: 20 equal bins from 0 to 1 (`flagging.composite_bins`, the same bins as the report's chart). The raw composite scores are sent too (one per respondent, in file order), as §7.11 asks.
- **fsQCA output** includes the spec, anchors, necessity table, the main run (full truth table and both solutions with every model and path) and every rerun of the robustness and calibration checks (each with its truth table, solutions and kept/missing/new paths). Per-respondent memberships and row assignments are left out: the website does not show them, and on large files they would multiply the response size.
- **Flagged respondents:** the top 200, ordered as in the report (most rules first, then highest composite). Each carries its ID (or "row N"), its CSV row, the rules that fired and the reasons text.
- **Flags CSV** (`/api/export/flags`, built by `report.respondent_table`): respondent, CSV row, every index, the composite score, one `flag_<rule>` column per applied rule (the index columns already use the bare rule names), rules triggered, flagged, reasons. It is written as UTF-8 with a BOM so that Excel opens it correctly. Only the schema's ID column is taken from the non-question columns, and `prepare_data` refuses an ID column that looks personal.
- **The sample CSV** is returned as text with `\n` line endings (the committed file uses `\r\n`). Both are valid CSV.

### Errors
- Every error is `{code, message}`. Codes and statuses: `invalid_csv`, `not_csv` and `data_mismatch` → 400 (the file cannot be read, is a spreadsheet or binary, or does not fit the schema); `invalid_json`, `invalid_schema`, `invalid_settings` and `invalid_request` → 422 (the request's settings are wrong or missing); `file_too_large` and `too_many_rows` → 413; `not_found` 404; `method_not_allowed` 405; `internal_error` 500.
- `ValueError` raised by the pipeline is reported as `invalid_settings` (422): the pipeline raises it for an invalid analysis, fsQCA spec, rules or `n_factors`, before any slow step. A `DataError` is reported as `data_mismatch` (400).
- **Unexpected errors** return a fixed 500 message. They are caught by a small middleware, not by Starlette's default handler, because that handler re-raises the error after replying, so the server would print the full message, which can quote uploaded answers. The log line holds only the exception type, the code location and the path. A test checks that a planted email address and answer label do not reach the response or the log.

### Limits and privacy
- **10 MB per file** (10 × 1024 × 1024 bytes) and **50,000 rows**. A request whose Content-Length is over 11 MB (10 MB plus 1 MB for the form framing and settings) is refused with 413 before it is read. A body sent without a Content-Length is counted as it arrives and refused once it passes the limit. The file itself is then checked against 10 MB, and the rows after reading.
- **Uploads stay in memory.** Starlette writes uploaded files over 1 MB to a temporary file on disk. `MultiPartParser.spool_max_size` is raised to the request limit, so nothing is written to disk (§2 rule 7).
- **Excel files are refused with a clear message.** Files starting with the ZIP (`.xlsx`) or OLE (`.xls`) signature, or containing NUL bytes (e.g. UTF-16 "Unicode text"), get `not_csv` with instructions to save as "CSV UTF-8".
- **CORS:** `ALLOWED_ORIGINS` (comma-separated) sets the allowed website addresses. Without it, only the local Vite dev server (`http://localhost:5173`, `http://127.0.0.1:5173`) is allowed. `Content-Disposition` is exposed so the website can read download file names. Error responses carry CORS headers too, so the website can show their messages.
- Endpoints are plain (non-async) functions, so FastAPI runs the CPU-heavy pipeline in its thread pool instead of blocking the server.

### Fix to the report (found while building the flags export)
- `report._respondent_ids` labelled respondents without an ID column by their position after empty rows were removed, not by their CSV row. On the Google Forms fixture (CSV row 11 is all blank), the respondent in CSV row 12 was labelled "row 11". It now uses the CSV row (header = row 1). It is public now as `respondent_ids`, together with `csv_rows` and `rule_status`.

### Not done
- The frontend's `src/api/schema.ts` cannot be generated yet: the frontend is created in Stage 12, which will generate it from `/openapi.json`.
- Starlette warns that its test client should use `httpx2` instead of `httpx`. `httpx` is the test dependency listed in BLUEPRINT §3, so it was not changed.

## Stage 12 — 9 November 2026

### Tooling and versions (`frontend/`)
- **Scaffold:** `create-vite` 9.3.4, React + TypeScript template with ESLint. Exact versions are pinned in `package.json` and `package-lock.json` (BLUEPRINT §3.3 version policy).
- **TypeScript 5.9.3, not 6.** The template now ships TypeScript 6, but `openapi-typescript` 7.13.0 (the latest, listed in §3.2) accepts only TypeScript 5. 5.9.3 is the newest version that every listed tool supports, which is what the version policy asks for. TypeScript 6 switches strict mode on by default, so the template had no `strict` setting; it is now set explicitly in both `tsconfig` files.
- **Node.js:** §3.2 says Node 20 LTS. Node 20 reached end of life in April 2026; this machine has Node 24 (the current LTS) and everything was built and tested with it. Stage 15 must pick a Node version Vercel supports **[check in Stage 15]**.
- **Tailwind 4.** The latest Tailwind configures tokens in CSS (`@theme` in `src/styles/global.css`), not in `tailwind.config.ts` as BLUEPRINT §4 shows. Tailwind's default colours, fonts, text sizes, radii and shadows are switched off, so components can only use the `docs/design.md` tokens (§9 there: "components use tokens only, never raw hex").
- **Small helpers needed by the listed tools,** added without a separate question because they are part of using those tools as intended: `jsdom` (the browser stand-in Vitest needs for component tests), `@testing-library/dom` (required by React Testing Library), `@testing-library/jest-dom` (readable test checks such as `toBeVisible`) and `eslint-config-prettier` (stops ESLint and Prettier from disagreeing about formatting). No other dependency was added. `recharts` and `framer-motion` are installed now (version policy) and used from Stage 13.
- **Fonts:** the three IBM Plex WOFF2 files and their licence are copied from the report's template folder into `src/styles/fonts/`, so the website and the report use the same files. No font package was added (design.md §3, owner approval of 27 October 2026).
- **`npm audit`** reports 10 moderate findings, all in ESLint's development dependencies (`minimatch` regular-expression slowness). They are not part of the built website. `npm audit fix --force` would install breaking major versions, so it was not run.

### API types
- `src/api/schema.ts` was generated by `openapi-typescript` from the running API's `/openapi.json` (`npm run gen:api`). It is excluded from ESLint and Prettier, so it stays exactly as generated.
- `src/test/fixtures/inspect_google_forms.json` is the real `/api/inspect` response for `backend/tests/fixtures/google_forms_sample.csv`, saved from the running API. The component tests use it instead of hand-written data.

### Screens built (Landing, Upload, Answer labels)
- **Where the flow stops in Stage 12.** The Scales screen comes in Stage 13. Instead of a placeholder screen, Stage 12 ends at the last real step: "Check answer labels" on the upload screen, and "Confirm labels" on the label screen. The step bar shows Scales, Results and Robustness as not yet reachable. Stage 13 adds the buttons that lead to Scales.
- **Upload:** drag and drop, or a file chooser (a real file input, so it works with the keyboard). Empty files and files over 10 MB are refused in the browser before anything is sent. Every other check (encoding, Excel files, 50,000 rows) stays with the API, and its message is shown as it is. The sample data goes through the same `/api/inspect` call as an upload.
- **Answer labels:**
  - Every recognised label can be changed. Unrecognised labels must be given a number or marked "Not a rating answer". A label marked that way is left out of `label_map`, so the backend counts it as an invalid (missing) answer, as it does today. They are never guessed (§7.12).
  - When the API finds no label set, the scale range is left empty and must be typed. The website does not suggest one.
  - When the API lists alternatives (e.g. a 7-point agreement set), the screen names them and the user can widen the range. The website does not hold its own copy of the label sets: they live only in `io.py`, so the two cannot drift apart.
- **Server wake-up:** before each upload the website calls `/api/health`. If there is no answer within 3 s it shows the §7.12 message, and it retries every 2 s for up to 90 s while the free server starts. The landing page also calls `/api/health` once when it opens, so the server starts waking while the visitor reads.
- **Errors:** the API's `{code, message}` is shown as it is. When there is no API answer, the website says it could not reach the server, or which status came back.
- **Accessibility:**
  - Each new screen moves keyboard focus to its heading.
  - Errors are announced (`role="alert"`) and the list of label problems receives focus.
  - Statuses always have a word and a symbol, not only a colour.
  - Wide tables scroll inside their own box.
  - Reduced-motion settings switch off transitions.

### Checked in a real browser
Headless Edge was driven through the flow at 1280 px and 375 px widths against the running API:
- the landing page;
- uploading the Google Forms fixture;
- refusing the unmapped "Strongly agre";
- mapping it and confirming;
- the sample data.

There were no browser errors or warnings. One bug was found and fixed: the hidden "missing" labels in the preview table made the whole page scroll sideways.

### Not verified
- The Google Forms and Microsoft Forms export steps on the landing page are written from general knowledge of those products, not checked against their current menus. The owner should try both once and correct the wording if needed.

## Stage 13 — 9 November 2026

### Scales screen (`src/screens/ScaleBuilder.tsx`, `src/lib/scales.ts`)
- **One row per column, with a "Scale" drop-down.** Each non-personal column is a row: a tick box for "this is a rating question", the answers seen in the file, a scale drop-down and a "Reverse-worded" tick box. It works with the keyboard and on a phone (the table scrolls inside its box) and needs no drag and drop.
  - Columns the API suggests as rating questions are ticked to start with.
  - Reverse-worded questions are never pre-ticked for an upload (§6.1). The sample uses its own schema.
- **One scale per question.** The backend allows a question in two scales, but the builder keeps each question in one scale. A loaded schema file that puts a question in two scales is refused with a message, not silently changed.
- **Checks before sending.** The website checks the draft before sending it, in the same words as `schema.py`:
  - at least two questions;
  - a whole-number range with lowest < highest;
  - at least one scale, each with a different name and at least two questions;
  - ID and completion-time columns that differ.

  It also refuses a range that no longer contains the confirmed answer labels' numbers. The API validates everything again, and any API error is shown as it is.
- **The answer range** comes from the confirmed labels, or from the sample's schema. Otherwise it is left empty and the screen lists the whole numbers seen in the ticked questions (e.g. "1, 2, 3, 4, 5, 6") to help. The website does not fill the range in itself.
- **Optional ID and completion-time columns** (with a unit) can be chosen from the columns that are not ticked as questions. Without an ID, flagged respondents are named by CSV row, as in the report.
- **Short codes.** The schema sent to the API uses the short codes (Q1, Q2, …) and includes `question_text` (code → original header) whenever any code differs from its header. The API renames the columns with it (`io.apply_short_codes`).
- **Schema file.** "Download schema" saves the schema as JSON, after the same checks. "Load a schema file" fills in the screen. A loaded file must use columns that exist in the upload. Its `label_map` and `question_text` are not used: the answer labels come from the label step, and the codes from this upload.
- **Changing the scales clears the results.** They described the old scales. The Results step becomes unavailable again until the checks are rerun.

### Results screen (`src/screens/Results.tsx`)
- **Order.** Verdict band, then key figures, then sections: Careless responding, Reliability, Factor structure, Sample size, Data checks, Limitations.
  - This follows design.md §4–5. Data checks come after the four main checks, not second as in the report: on bfi they are 25 "blank answers" lines, which would push the evidence down.
  - fsQCA is not shown, as BLUEPRINT §7.14 says. It stays in the HTML report.
- **Everything shown comes from `/api/analyze`:** statuses, sentences, rule descriptions, counts, histogram bins and loadings. The website only formats numbers (two decimals; "—" when the API sends no value; p below 0.001 as "< 0.001").
  - The labels "weak" and "cross" in the loadings caption quote the thresholds in `structure.py` (0.30). The comment in `LoadingsTable.tsx` points there.
- **Verdict band:**
  - the status word and icon, the API's sentence, and one chip per check, each with an icon, a word and a colour;
  - chips with a section on this screen link to it, and each chip's reason is shown on hover and under its section heading;
  - Robustness shows "Not checked"; its screen is Stage 14;
  - it fades in over 150 ms, the site's only animation, which is switched off for reduced motion.
- **Flag table:** the API's top 200, in its order (most rules first, then highest composite). Every column except Reasons can be sorted, and the sort state is shown with an arrow and `aria-sort`.
  - IDs sort as numbers ("9" before "100"), and a missing composite sorts last.
  - 25 rows are shown at first, with "Show all 200".
- **Charts (Recharts):**
  - **Histogram:** the API's 20 bins, in Signal, with no legend. Its caption is the API's composite-score note.
  - **Scree plot:** observed eigenvalues as a solid Signal line with dots; the random-data threshold as a dashed Copper line; both named at their right end and in a legend; the suggested number of factors as a Graphite rule.
  - Both have hover tooltips, a "Show as table" switch and a text description in numbers for screen readers. Chart animation is off.
- **Chart colours** are repeated in `src/lib/tokens.ts`, because Recharts needs colour values, not Tailwind classes. `tokens.test.ts` fails if they ever differ from `global.css`.
- **Loading on demand.** The Results screen loads only when it is opened. The chart library is most of the code, so the first page fell from 827 KB to 265 KB (82 KB compressed). Vite still warns that the Results file is over 500 KB (563 KB, 166 KB compressed); that is the chart library itself.
- **Development server fix.** Because the Results screen loads on demand, the dev server first meets `recharts` and `framer-motion` when results open. It then reloaded the page, which cleared the app's state and sent the user back to the landing page. `vite.config.ts` now prepares both libraries at start-up. This only affected `npm run dev`.

### Tests
- Real API responses for the bfi sample are saved as fixtures: `inspect_bfi.json`, `sample_schema_bfi.json` and `analyze_bfi.json`. The component tests use them, so they check against what the API actually sends.
- Component tests cover the scale builder, the flag table and the Results screen (§7.12 asks for the label-mapping screen, the scale builder and the flag table). App tests run both flows end to end with a mocked API:
  - Google Forms upload → labels → scales → results, checking the schema that is sent;
  - the sample data;
  - results cleared after a change to the scales;
  - an API error.

### Checked in a real browser
Headless Edge ran both flows against the running API at 1280 px and 375 px wide:
- the sample: scales already filled in → Run checks → results, with all 20 histogram bars and both scree lines drawn;
- the Google Forms fixture: labels → "Create at least one scale" refused → a Teamwork scale (Q1–Q4, Q2 reverse-worded) → results.

There were no browser errors or warnings and no sideways scrolling. Fixed after looking at the screenshots:
- the scree plot's end labels overlapped;
- "Suggested" collided with the axis on a phone;
- row headers were centred;
- the histogram caption was repeated;
- long table captions were cut off on a phone.

## Stage 14 — 9 November 2026

### Robustness screen (`src/screens/Robustness.tsx`, `src/lib/robustness.ts`)
- **The analysis.** The user declares one analysis (§7.6): compare a scale between two groups, or correlate two scales.
  - The group column can be any column that is not a question, the ID or the time column. Personal columns are never offered.
  - When the API lists every value of the column (20 or fewer), the two groups are chosen from a list. Otherwise they are typed, exactly as in the file.
  - Nothing is pre-chosen except the first scale(s): the column and both groups are left for the user to pick.
  - A kind of analysis the file cannot support (no column to group by, or fewer than two scales) is shown but disabled, with the reason.
- **What is sent.** `/api/robustness` gets the same file and schema as the results, which the website keeps from the "Run checks" request.
- **The result** shows the API's status, reason and sentence, and the variant table. In the table:
  - N, with the group sizes for a comparison;
  - the estimate, 95% CI, p, significant, direction, effect size and the companion test;
  - a variant that changed the result has a tint and the words "⚠ changed".

  For a correlation, the effect size is r itself, so it is not shown twice. When a new result arrives, it is scrolled into view and its heading receives focus.
- **Verdict band.** The API's robustness response includes the verdict band updated with robustness. The Results screen then shows that band instead of the one from `/api/analyze`, so the Robustness chip changes from "Not checked" to the result. Results now has a Robustness section ("Check robustness", or the result) that the chip links to.
- **Clearing.** A change to the labels or the scales clears the results and the robustness check together.

### Downloads (`src/components/Downloads.tsx`)
- **Report and flags CSV.** Both are made by the API from the same file and schema (`/api/report`, `/api/export/flags`). The report includes the robustness analysis once one has been checked.
  - The file name is the one the API sends in `Content-Disposition` (e.g. `surveydoctor_report_bfi.html`).
  - Each request shows "Preparing the report…", the wake-up message when the server is slow, and the API's error message if it fails.
- **Schema JSON.** It is made in the browser from the schema that was sent; it is the same file as "Download schema" on the Scales screen.
- **Where they appear.** In a Downloads section on the Results screen and on the Robustness screen. The flag table points to the CSV for the full list.

### States, accessibility and layout
- **Every request has its states.** Each request that goes to the API (upload, sample, run checks, robustness, report, flags) shows:
  - a "…" progress message;
  - the wake-up message after 3 s without an answer;
  - the API's own error message in a red box (`role="alert"`).

  The Results and Robustness screens show "Loading…" while their code loads. Empty states have a sentence: no flagged respondents, no robustness check yet, factor analysis skipped.
- **"Skip to content" link.** It appears on the first Tab.
- **Focus.** Each new screen moves focus to its heading. Error lists and new robustness results receive focus.
- **Defects found and fixed:**
  - Two width classes on the same robustness field clashed.
  - Mann–Whitney U was shown without thousands separators.

### Checked in a real browser (headless Edge, 1280 px and 375 px, against the running API)
- **Accessibility audit** with the browser's accessibility tree, on the landing, upload, labels, scales, results and robustness screens. Every button, link, input, drop-down, tick box and radio button has a name; each screen has exactly one h1; no page scrolls sideways.
- **Keyboard:** the first Tab stop is "Skip to content".
- **Error states:**
  - an Excel file (ZIP signature) gets the API's "This looks like an Excel workbook…" message;
  - an empty file gets "The file is empty…" without being sent.
- **Wake-up**, with the API stopped:
  - after 1 s the page says "Loading the sample data…";
  - after 4 s it adds "Starting the analysis server — this can take up to a minute on the free plan.";
  - after the API was restarted, the sample loaded by itself 9 s after the click.
- **Downloads** (Google Forms fixture, Teamwork scale), saved by the browser:
  - the report (376 KB): it mentions Teamwork, loads nothing from the internet, and contains no email address or name from the file;
  - the flags CSV: 11 respondents (the fixture's 12th row is blank and is removed), with no email addresses or names;
  - the schema JSON: the Teamwork scale, Q2 reverse-worded, and "Strongly agre" → 5.
- **Robustness on the sample:**
  - the empty form is refused with "Choose the column that defines the groups";
  - Agreeableness by gender 1 vs 2 gives "Stable", "No concern" and a 4-row variant table;
  - back on Results, the Robustness chip says "No concern".
- No browser errors or warnings. The deliberate bad uploads' 400 answers were not counted as errors.

### For the owner
- `docs/qa_checklist.md` is the manual click-through for desktop and phone width with the messy CSV. Its log table is for the owner to fill in.
- Not verified: the Google Forms and Microsoft Forms export steps on the landing page (carried over from Stage 12).

## Website refresh — 11 November 2026

The owner asked for a website that looks professional yet modern, with features that show expert data analysis, and delegated the design decisions. The plan is in `docs/design.md` §11. What was done:

### API change
- **New fields.** `/api/analyze` now also returns `methods` (name and description of each method) and `references`.
- **One source.** The text comes from a new function, `report.methods_and_references(with_fsqca)`, which the HTML report uses too, so the website and the report can never describe the methods differently.
- **fsQCA.** Its method and references are included only when the fsQCA was run.
- **Test.** `test_api.py::test_analyze_methods_match_the_report` checks both cases.
- **No other values changed.** The saved `analyze_bfi.json` fixture gained only these two fields.

### Website
- **Look.**
  - A Canvas background with white cards (border, 8 px radius, soft shadow).
  - A sticky header with a new logo mark, which is also the new favicon.
  - Numbered circles in the step bar.
  - A dark hero on the landing page.

  The new colour pairs were all measured against WCAG 2.1 (`design.md` §11).
- **Landing page.**
  - Hero with the promise, the two actions and a product preview drawn from interface shapes, with no numbers.
  - "How it works" in three steps; the five checks as cards with the methods named.
  - "Numbers you can stand behind", linking to `docs/validation.md` on GitHub (the repository is public).
  - The export guide; the privacy note.
- **Results dashboard.**
  - Verdict card with one tile per check that shows its reason.
  - Key-figure cards; "Copy results text"; a link to the downloads.
  - A sticky side navigation that marks the section in view and shows each check's status dot.
  - Every section is a card with "How this is computed" (the API's method text).
  - A final "Methods and references" section.
- **New displays.** All of them show API values only.
  - **Reliability forest plot:** alpha with its 95% CI and omega per scale, against the 0.70 line.
  - **Robustness forest plot:** the estimate and CI per exclusion variant, against 0. It is on the Robustness screen and in the Results robustness section.
  - **Loadings heatmap:** 6 Signal shades for positive and 3 Copper shades for negative loadings, with the value always printed.
  - **Flag explorer:** filter by rule (chips with the number in the list), search by respondent ID or CSV row, one reason per line.
  - **Data checks grouped** as in the report: the 24 bfi "blank answers" lines become one row.
  - **Sample size** as three cards.
- **Not a statistic.** The only arithmetic on the website is for display:
  - axis positions and ticks of the forest plots;
  - the shade step of a loading;
  - counting rows per rule in the flag list;
  - the total of blank answers (as in the report).
- **Defects found and fixed during the refresh:**
  - the zero tick of the forest plots showed as "-0.0" (negative zero);
  - on a phone, the robustness plot's long labels squeezed the plot and its axis numbers overlapped (labels now take their own line);
  - the rule chips' spoken names ran label and count together ("Longstring2"; now "Longstring, 2 in the list").
- **Export guide** checked against Google's and Microsoft's help pages (11 November 2026). Microsoft's tab is now "View responses", and the download is under the arrow next to "Open results in Excel" ("Download a copy").

### Tests
- 145 website tests, including new ones for:
  - methods text, sorting and filtering, heatmap shading, side navigation and copying results;
  - grouped data checks, axis ticks and both forest plots' spoken descriptions.
- Backend: the new API test.
- The automated browser run of `docs/qa_checklist.md` passed 51 of 51 checks before and after the refresh (log in the checklist).

## v1.1: real-world surveys — 11 November 2026

The owner asked for SurveyDoctor to be industry-ready, with useful insights for any survey (for example student feedback on courses and teachers), and free of errors and known limitations before it goes online. Deployment (Stage 15) stays deferred. The scope is BLUEPRINT §14. The supervisor is to be informed.

### New inputs
- **Attention checks.**
  - The schema field `attention_checks` maps a column to its instructed answer number; text answers go through `label_map`.
  - An answer that is not on the scale counts as failed; a blank is neither passed nor failed and is reported as a data check.
  - The new rule `attention_check` (on by default, 1 or more failures) gives the reason "Failed k of n attention check(s)".
  - It is left out of the composite score, which stays a ranking of the original indices (§14.1).
  - Without checks, the rule is skipped quietly and the limitations recommend adding one.
- **Start and end times.**
  - `start_column` and `end_column` give the completion time as end − start (Microsoft Forms exports "Start time" and "Completion time").
  - Dates are read both month-first and day-first, and the reading that parses more values wins. A day-first value such as 14/09 decides it.
  - Negative or unparseable durations are left out and reported.
- **Validation.** No column may have two roles. Start and end come together and exclude a duration column. An attention column cannot be a question. The instructed answer must be a whole number in the scale range.
- **Website.** The Scales screen has a completion-time choice (none / one column / start and end) and an attention-check list whose answer menu is labelled from the confirmed labels ("4 (agree)").

### Survey insights (`descriptives.py`)
Descriptive statistics only (§14.3), with no new hypothesis tests:
- the share of answers below, at and above the midpoint for each question;
- each scale's mean with a t-based 95% CI, also without the respondents flagged by two or more rules, and the shift between the two;
- the three highest- and lowest-rated questions after reverse scoring;
- scale means by group, for up to 10 columns. A column qualifies with 2–30 values and at least two groups of 5 or more. Smaller groups show "too few" without a mean, to protect anonymity in small classes. Personal columns are never used.

They appear on the website as the first Results section, "What respondents said", and in the report as "2 Survey overview" (later sections renumbered 3–11).

### Problems found on real data, and what was done
The course-feedback sample (below) was the first large real form export. It exposed four things:
- **Same answer everywhere.** 2,985 of 5,820 students (51.3%) gave the same answer to all 28 questions. That makes every question correlate with every other: alpha is 0.98 for both scales and the two scales do not separate. The insights now count these respondents. When they are 20% or more, the limitations say that alpha and the factor results are inflated.
- **Flag rates.** 5,557 (95.5%) are flagged by at least one rule; longstring alone flags 4,098. This is the data, not a fault: half the file is straightlined. The verdict is "review", and the flag rules can be changed on the Results screen.
- **Power-calculation crash (a real bug).** At n = 5,820, statsmodels returned a one-element array that numpy 2 refuses to turn into a number, so the analysis failed. At n = 267 the solver also returned a negative d (−0.34).
  - The fix:
    - `_scalar` accepts one-element arrays and takes the absolute value;
    - every solution is checked to reach the target power within 0.001;
    - the root is searched in a bracket that starts at the normal approximation and doubles until it contains the answer.
  - A scan of 11,141 sample sizes (4 to 60,000) now gives no failures. The G*Power reference tests still match, and a regression test runs over several n.
- **Vague status.** "Even-odd consistency: not applied (index not computed)" did not say why. A rule that could not be computed now gives the index's own reason. For example: "not applied (it needs at least 3 scales with 4 or more items, and this survey has 2)".

### Second sample: course feedback
- UCI "Turkiye Student Evaluation" (Fokoue & Gunduz, 2013, CC BY 4.0): 5,820 evaluations, 13 courses, 3 instructors, 28 questions rated 1–5.
- `scripts/download_course_feedback.py` gives the columns their full question wording, as a real export would have, and readable names for the descriptive columns. No value is changed.
- The changes and the attribution are stated in the script, in `backend/data/sample/README.md` and on the Upload screen, as the licence asks.
- `/api/sample?name=course_feedback`. The landing page offers "Try 5,820 real course evaluations"; the Upload screen offers both samples.
- On this sample, Instructor 3 (3,601 evaluations) is rated lowest on both scales (Course 2.96, Instructor 3.14, against 3.28–3.48 for instructors 1 and 2), with CIs that do not overlap.

### Hardening
- **Stress test** (`scripts/stress_test.py`, 50,000 rows resampled from bfi with times and an attention check): the pipeline takes 4.5 s and `/api/analyze` 4.6 s. One request peaks at 417 MB and a combined run at 491 MB, against 512 MB on Render's free plan.
- **One analysis at a time.** Because of that peak, analyses queue behind a semaphore (`ANALYSIS_CONCURRENCY`, default 1); a test checks that two requests never overlap.
- **Request limit.** Each client gets 20 requests per minute (`RATE_LIMIT_PER_MINUTE`; 0 switches it off). Above that, the API answers 429 with `Retry-After` and a plain-English message. Behind a proxy the client is the last `X-Forwarded-For` entry, because that is the one the proxy itself adds and the client cannot forge.
- **Security headers** on every response: `nosniff`, `X-Frame-Options: DENY`, `no-referrer`, `no-store`.
- **Error boundary.** If a screen crashes, the website shows a message and a "Start over" button instead of a blank page. The upload is not kept.
- **CI.** `.github/workflows/ci.yml` runs ruff, the backend tests, and the website's lint, format check, tests and build on every push. It has not run on GitHub yet; the first push will show whether it passes there.

### Tests
- Backend: 591 tests, ruff clean. New: `test_descriptives.py` and `test_v11_inputs.py`, plus API tests for insights, attention checks and times through the API, the request limit, the headers, the queue and the second sample.
- Website: tests for the insights section, the new Scales controls, the error boundary and the second sample.
- The automated browser run of `docs/qa_checklist.md` now has a section 10 (course feedback and insights); log in the checklist.

## Flag rules: correlation rules need 90% certainty — 7 December 2026

**Problem.** The default rule flagged 24.5% of bfi, 45.9% of DASS and 95.5% of the course-feedback sample (`results/flag_rates.md`). On DASS the flags were no better than chance (precision 0.135 against a base rate of 0.131, `results/proxy_eval_summary.md`), and in the simulation at 5% contamination only about 17% of flagged respondents were careless. A tool that flags a quarter of a clean survey cannot be trusted by a teacher or a supervisor.

**Cause.** Even-odd, psychometric synonyms and person-total are correlations *within one respondent*, and two of them rest on very few points: even-odd on one point per scale (3 for DASS, 5 for bfi), synonyms on as few as 3 pairs. A correlation from 3–5 points is mostly chance, so many attentive respondents fall below the cut-off. Synonyms has a second weakness: a respondent whose answers barely vary has a near-zero correlation whatever they meant (on course feedback, 65% of the least varied quarter fell below 0 against 43% of the most varied).

**Change.** These three rules now fire only when the correlation is *clearly* below the threshold: when the upper end of its one-sided confidence interval (Fisher z, `certainty` 0.90) is below it. The thresholds themselves (0.30, 0, 0) are unchanged. With 3 or fewer points a rule can never fire, and the warnings say so. `certainty: 0.5` restores the plain cut-off. The indices now carry the number of points they rest on (`even_odd_n`, `psychsyn_n`, `person_total_n`), and the reasons say it (e.g. "Even-odd r = -0.90 across 12 scales (90% upper bound -0.78, threshold < 0.30)").

**Why 0.90.** A sweep over 0.5–0.95 on the simulation and the three real datasets (session scratch script; the chosen setting's results are in `results/`) showed a smooth trade-off. 0.90 is a conventional level and the lowest one at which, at 10% contamination, a flag is right more often than wrong for random, straightline and midpoint responding (`results/simulation_summary.md`: precision 0.612, 0.541 and 0.572). This was chosen after seeing the data, so it is a judgement, not a validated optimum; the supervisor should confirm it.

**Effect** (`results/flag_rates.md`, `results/simulation_summary.md`, `results/proxy_eval_summary.md`):
- bfi: 686 → 166 flagged by any rule (24.5% → 5.9%); 72 → 9 by two or more.
- DASS: 45.9% → 11.3% by any rule; precision 0.135 → 0.157 (two or more rules: 0.271). The proxy evaluation's own longstring (presentation order) gives 12.4%.
- Course feedback: 95.5% → 88.1%. What remains is longstring (70.4%): half the students gave the same answer to every question. A new limitation says that in feedback forms worded in one direction this can be genuine agreement, which SurveyDoctor cannot tell apart from carelessness.
- Simulation, default rule at 5% contamination: precision for random responding 0.174 → 0.423, straightlining 0.180 → 0.438; recall for random 0.921 → 0.725.
- **Cost:** zigzag ("patterned") responding is now rarely flagged (recall 0.84 → 0.00 at 5%), and partial carelessness less often. The person-total index still ranks patterned respondents highly (ROC-AUC 0.92), so they appear near the top of the composite-based robustness variant. A limitation in every report says this.

**Also fixed.** A tiny negative mean shift was shown as "-0.00"; changes that round to zero now read "0.00". In the evaluation tables, precision is "–" (undefined) when a rule flags nobody, instead of 0.

**For the supervisor:** confirm the 0.90 certainty, or choose another level (0.5 = plain cut-offs).

## Launch work: Excel, limits, policy pages, accessibility, security — 7 December 2026

The owner asked for every launch-plan item that does not need an account (`docs/launch_plan.md`, A–E) on 7 December 2026 ("do everything you need to do in the list"). This entry records the choices made along the way.

### Excel files (D1)

- **New dependency: `openpyxl` 3.1.5** (and its helper `et-xmlfile` 2.0.0), both MIT. Approved by the owner on 7 December 2026 as part of "do everything in the list", which included D1 ("needs `openpyxl`, owner approval"). Microsoft Forms downloads responses as `.xlsx`, so without it the most common college export was refused.
- The **first sheet** is read, with cached formula results (`data_only`), and turned into the same CSV text a "Save as CSV" would give: whole numbers without `.0`, dates as `YYYY-MM-DD HH:MM:SS`, empty rows skipped. Everything after that is the existing CSV path, so the checks, issues and messages are identical (`tests/test_xlsx.py` compares the two on the messy Google Forms fixture).
- **Zip-bomb guard:** a workbook is refused if it is not a valid zip or unpacks to more than 100 MB. Old `.xls` files are recognised by their signature and explained ("Save As … Excel Workbook (.xlsx) or CSV UTF-8").

### Limits and the rate limit (C2, C3)

- **`MAX_ROWS`** (default 50,000, clamped to 100–50,000) and the upload size are reported by `/api/health`, so the website states the server's real limit on the Upload screen. `render.yaml` sets 25,000.
- **Memory, re-measured on Linux** (`scripts/stress_test.py --api-only`, 7 December 2026): peak 336 MB at 25,000 rows and 468 MB at 50,000. The earlier figures (about 420 MB on Windows in November; 491 MB in the launch plan) were replaced in the code comments and README. 468 MB leaves too little of Render's 512 MB, hence 25,000.
- **Rate limit:** 60 analyses (POST requests) per minute per address, up from 20, because a class on one college Wi-Fi shares an address; reading endpoints are not counted. The client address is the last `X-Forwarded-For` entry (the one the nearest proxy added) unless `CLIENT_IP_HEADER` names a proxy header. Which one is right on Render can only be checked after deploying; `docs/deploy.md` §4 has the test.
- **The rate limiter now forgets addresses** after at most two minutes. Before, it swept only when more than 1,000 addresses had piled up, so on a quiet server an address could stay in memory for days. Found while writing the Privacy page, which states the two minutes.

### Flags CSV: spreadsheet formulas (D2)

Text cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return get a leading `'`, the usual defence against formula injection (OWASP "CSV Injection"). Numeric columns are untouched, so negative correlations stay numbers. The respondent ID comes from the user's own file, which is why this matters.

### Help, Privacy, Terms and Credits pages (D3, E1, E2)

- Four pages, linked from the footer and addressable as `#help`, `#privacy`, `#terms` and `#credits`. Opening one hides the flow instead of unmounting it, so an upload or results survive a look at the help page.
- **Privacy** states only what the code does: the file is sent over HTTPS, processed in memory and discarded; it is sent again for each step; personal-looking columns are left out of the checks but are still in the file sent; no cookies, storage, analytics or third-party assets (fonts are self-hosted); the hosts keep their own request logs; the server's error log holds the error type and path only; rate-limit counts are forgotten within two minutes; the server runs in Singapore (`render.yaml` now pins the region). It names India's DPDP Act 2023 only to say that the uploader stays responsible for their respondents' data. **Both policy pages are drafts by Claude Code and should be read by someone qualified before the site is promoted** (launch plan E1).
- Contact is the project's GitHub issues page (public), with a warning not to post data there. No personal contact details are published.
- **Credits** name the bfi source (R package `psych`, IPIP items, SAPA project) and the course-feedback source with its CC BY 4.0 licence and the changes made, as CC BY requires.

### Accessibility (D5)

An axe-core audit (WCAG 2.1 A and AA) of every screen, run by the new `frontend/scripts/qa_browser.mjs`, found three problems, all fixed:
1. The rule filter buttons in the flagged-respondents table had an `aria-label` ("Longstring, 4 in the list") that did not contain their visible text ("Longstring 4"), so voice-control users could not name them (WCAG 2.5.3). The visible text now is the name, with " in the list" for screen readers only.
2. The histogram and scree plot are images (`role="img"` with a description, and a table view), but Recharts 3 adds its own focusable keyboard layer inside. It is switched off (`accessibilityLayer={false}`) for these two charts.
3. The "Order" menu of the answers-per-question chart was inside the chart's image, where screen readers cannot reach it. `ChartFrame` now has a `controls` slot beside "Show as table", and the menu is there.
A colour-contrast finding on the verdict band turned out to be the audit measuring during its 150 ms fade-in; the QA script now waits until the band is fully shown, and records that it gets there.

### Security and dependencies (E4)

- `pip-audit` found 42 known vulnerabilities in `pillow` 12.3.0 (used by matplotlib for the report's charts) and 2 in `opentelemetry-api` 1.45.0. Upgraded to 13.0.0 and 1.45.2, the fixed versions it named; all 623 backend tests pass, including `tests/test_report.py`, which checks that the report's charts are valid PNGs. `pip-audit` now reports none.
- `npm audit fix` updated `cross-spawn` (critical, development tools only, Windows). The remaining finding is `minimatch` (moderate) inside ESLint's own dependencies; only a forced major upgrade of the lint tools fixes it, and it reads only this project's file patterns, so it was left (as in Stage 13).
- CI now runs `pip-audit -r requirements.txt` and `npm audit --omit=dev --audit-level=high` (the website's shipped packages).

### Other

- The Results chunk (585 KB) is split: the chart library and the animation library are cached separately, and no chunk exceeds Vite's 500 KB warning.
- `frontend/scripts/update_fixtures.py` saves real API responses as the website's test fixtures, so they cannot drift from the API by hand-editing.
- The httpx test-client deprecation warning is filtered in `pyproject.toml` (launch plan A5): replacing `httpx` would be a dependency change for no user benefit.
- **Automated QA** (`frontend/scripts/qa_browser.mjs`): 88 of 88 checks passed on 7 December 2026 (see the log in `docs/qa_checklist.md`).
- **A sentence that read "moves no scale mean by more than 0.00 points"** (seen in the README screenshot) now reads "changes each scale mean by less than 0.01 points" when the largest change rounds to zero; a test pins both wordings (624 backend tests).
- **Example report and screenshots** for the README: `docs/example_report_bfi.html` (from `scripts/report_bfi.py`) and `docs/screenshots/`, taken from the production build with the bfi sample.
