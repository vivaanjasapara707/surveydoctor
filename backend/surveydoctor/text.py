"""Templated wording for the report and the API (BLUEPRINT §7.10).

Every sentence here is a fixed template filled with computed values: no free text, and no
language model. This module also decides the status of each check and the overall verdict
shown at the top of the results, using the rules the owner approved in docs/design.md §5:

* Careless responding: Review if anyone is flagged by 2 or more rules; never Problem.
* Reliability: Review if any alpha is below 0.70 (or not computable) or an item looks
  reverse-worded; never Problem.
* Structure: Review if KMO is below 0.60, a scale shares its factor, or the analysis was
  skipped; never Problem.
* Robustness: "stable" -> Clear, "sensitive" -> Review, "unstable" -> Problem.

The overall status is the worst check status. Checks that did not run are "not_checked"
and never count as clear evidence.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from surveydoctor.flagging import longstring_threshold
from surveydoctor.fsqca import FsqcaCheck, FsqcaResults, FsqcaRun, FsqcaSpec
from surveydoctor.power import SensitivityResult
from surveydoctor.reliability import ScaleReliability
from surveydoctor.robustness import GroupComparison, RobustnessResult
from surveydoctor.structure import MIN_KMO, MIN_N_PER_ITEM, MIN_N_STABLE, StructureResults

if TYPE_CHECKING:
    from surveydoctor.descriptives import Descriptives, ItemSummary
    from surveydoctor.pipeline import Results

Status = Literal["clear", "review", "problem", "not_checked"]

ALPHA_ACCEPTABLE = 0.70  # BLUEPRINT §7.10: "commonly treated as acceptable"

STATUS_WORDS: dict[str, str] = {
    "clear": "No concerns",
    "review": "Review",
    "problem": "Serious concern",
    "not_checked": "Not checked",
}
STATUS_ICONS: dict[str, str] = {"clear": "✓", "review": "⚠", "problem": "✕", "not_checked": "–"}
HEADLINES: dict[str, str] = {
    "clear": "No concerns found by these checks",
    "review": "Review before drawing conclusions",
    "problem": "Serious concern",
}
_SEVERITY = {"not_checked": 0, "clear": 1, "review": 2, "problem": 3}

VARIANT_SHORT: dict[str, str] = {  # table rows; the Excluded column gives the count
    "all": "All respondents",
    "any_rule": "Without flagged (any rule)",
    "two_rules": "Without flagged (2+ rules)",
    "composite_top10": "Without top 10% composite",
}
VARIANT_LABELS: dict[str, str] = {
    "all": "All respondents",
    "any_rule": "Excluding respondents flagged by any rule",
    "two_rules": "Excluding respondents flagged by two or more rules",
    "composite_top10": "Excluding the top 10% composite scores",
}

CONVENIENCE_SAMPLE = (
    "Statistical checks cannot fix who was sampled. If respondents were recruited through "
    "personal networks or social media, results may not generalise."
)
FLAGS_ARE_HEURISTICS = (
    "Flag thresholds are heuristics and conventions, not proven cut-offs. A flag is a reason "
    "to look at a respondent, not proof that they answered carelessly."
)
CONSISTENCY_RULES_NOTE = (
    "To keep false alarms down, the consistency rules (even-odd, synonyms, person-total) "
    "flag only correlations that are clearly low, allowing for how many answers they rest "
    "on. In SurveyDoctor's simulation study this means zigzag patterns (1-2-3-4-5-4-3…) are "
    "rarely flagged, although the person-total index still ranks them as unusual."
)
COMPOSITE_NOTE = (
    "The composite score is a relative ranking within this file, not a probability. In "
    "SurveyDoctor's simulation study it separated straightlining and midpoint responding "
    "poorly; the longstring index is the one that catches those patterns."
)
ITEM_ORDER_NOTE = (
    "Longstring assumes every respondent saw the questions in the order given in the schema. "
    "If the survey shuffled the question order, treat longstring results with caution."
)
ALPHA_CAVEAT = "High alpha does not prove that a scale measures a single concept."
PEARSON_LIMITATION = (
    "Factor analysis uses Pearson correlations, which treat ordinal answers (such as 1–5 "
    "ratings) as continuous. This can understate how strongly items are related."
)
NO_DURATION = (
    "The data has no completion-time column, so response-time screening was not performed."
)
# Share of same-answer respondents from which alpha and the factor results get a warning.
SAME_ANSWER_WARNING_SHARE = 0.20
SAME_ANSWER_INFLATES = (
    "Many respondents gave the same answer to every question. Their answers make every "
    "question correlate with every other, so alpha and the factor results look stronger and "
    "more uniform than the questions really are; check them again without these respondents."
)
# Share of respondents flagged by the longstring rule from which its flags get a caveat.
LONGSTRING_COMMON_SHARE = 0.20


def longstring_common_sentence(share: str, run_length: int) -> str:
    """Caveat for surveys in which many respondents gave long runs of the same answer."""
    return (
        f"{share} of respondents gave the same answer to {run_length} or more questions in a "
        "row. When every question is worded in the same direction, as in many feedback "
        "forms, this can be genuine all-round agreement rather than carelessness, and "
        "SurveyDoctor cannot tell the two apart. A reverse-worded question or an attention "
        "check in the next survey would."
    )


NO_ATTENTION_CHECKS = (
    "No attention checks were declared. An instructed question such as “Select ‘Agree’ "
    "here” is the most direct sign of careless responding; adding one to the next survey "
    "makes this screening stronger."
)
FSQCA_LIMITATIONS = [
    "fsQCA solutions describe set relations in this sample, not causes.",
    "fsQCA results depend on the calibration anchors, which are a modelling choice.",
    "Likert scale scores take few distinct values, so fuzzy memberships are coarse and many "
    "respondents tie, some exactly at the crossover.",
]
FSQCA_NOTATION = (
    "“~” means the condition is absent (low membership), “*” means and, and “+” separates "
    "alternative paths (or)."
)
NECESSITY_CAVEAT = (
    "Passing the threshold is consistent with necessity, not proof of it. A low relevance of "
    "necessity (RoN) suggests a trivial necessary condition: one that almost everyone has."
)
CALIBRATION_LABELS: dict[str, str] = {
    "all": "Anchors as used",
    "crossover_lower": "Crossover lower (45th percentile, or 0.5 points lower)",
    "crossover_higher": "Crossover higher (55th percentile, or 0.5 points higher)",
    "outer_closer": "Outer anchors closer (90th and 10th percentiles, or 0.5 points inward)",
}
SOLUTION_LABELS = {"complex": "Complex solution", "parsimonious": "Parsimonious solution"}


@dataclass
class CheckStatus:
    """One chip of the verdict band: which check, its status and a one-line reason."""

    check: str
    label: str
    status: Status
    reason: str


@dataclass
class Verdict:
    """The verdict band: overall status, headline, one sentence, and one chip per check."""

    status: Status
    headline: str
    sentence: str
    checks: list[CheckStatus]


# --- Number formatting --------------------------------------------------------------------


def fmt(value: float, decimals: int = 2) -> str:
    """A number with a fixed number of decimals, or an en dash if it is missing."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return "–"
    text = f"{value:.{decimals}f}"
    return text[1:] if text.startswith("-") and float(text) == 0 else text  # no "-0.00"


def fmt_p(p: float) -> str:
    """p-value text: "p < 0.001" for very small values, otherwise three decimals."""
    if p is None or math.isnan(p):
        return "p not computed"
    return "p < 0.001" if p < 0.001 else f"p = {p:.3f}"


def fmt_count(n: int) -> str:
    """A count with thousands separators, e.g. 2,800."""
    return f"{n:,}"


def fmt_signed(value: float, decimals: int = 2) -> str:
    """A change with its sign, e.g. +0.12 or -0.05; a change that rounds to zero is "0.00",
    never "-0.00" or "+0.00"."""
    text = f"{value:+.{decimals}f}"
    return text[1:] if float(text) == 0 else text


def fmt_share(part: int, whole: int) -> str:
    """A share as a percentage with one decimal, e.g. 24.5%."""
    return "–" if whole == 0 else f"{100 * part / whole:.1f}%"


def join_names(names: list[str]) -> str:
    """'A', 'A and B', 'A, B and C'."""
    if len(names) <= 1:
        return "".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]


# --- Check statuses -----------------------------------------------------------------------


def careless_status(results: Results) -> CheckStatus:
    """Review if anyone is flagged by two or more rules; never Problem (flags are heuristics)."""
    n2 = results.overview.n_flagged_two_rules
    if n2 > 0:
        reason = f"{fmt_count(n2)} respondents were flagged by two or more rules."
        return CheckStatus("careless", "Careless responding", "review", reason)
    reason = "Nobody was flagged by two or more rules."
    return CheckStatus("careless", "Careless responding", "clear", reason)


def reliability_status(reliability: dict[str, ScaleReliability]) -> CheckStatus:
    """Review if any scale's alpha is below 0.70 or not computable, or an item looks reversed."""
    if not reliability:
        return CheckStatus("reliability", "Reliability", "not_checked", "No scales were declared.")
    low = [r.scale for r in reliability.values() if r.alpha < ALPHA_ACCEPTABLE]
    missing = [r.scale for r in reliability.values() if math.isnan(r.alpha)]
    reversed_items = [w.item for r in reliability.values() for w in r.reverse_warnings]
    problems = []
    if low:
        problems.append(f"alpha is below {ALPHA_ACCEPTABLE:.2f} for {join_names(low)}")
    if missing:
        problems.append(f"alpha could not be computed for {join_names(missing)}")
    if reversed_items:
        problems.append(f"possibly reverse-worded items: {join_names(reversed_items)}")
    if problems:
        reason = "; ".join(problems)
        return CheckStatus(
            "reliability", "Reliability", "review", reason[0].upper() + reason[1:] + "."
        )
    return CheckStatus(
        "reliability", "Reliability", "clear",
        f"Every scale has alpha of {ALPHA_ACCEPTABLE:.2f} or more.",
    )  # fmt: skip


def structure_status(structure: StructureResults) -> CheckStatus:
    """Review if KMO < 0.60, a scale shares its factor or the analysis was skipped."""
    label = "Factor structure"
    if structure.skipped_reason is not None or structure.kmo is None:
        return CheckStatus("structure", label, "review", "The factor analysis could not be run.")
    problems = []
    if structure.kmo.overall < MIN_KMO:
        problems.append(f"KMO is {fmt(structure.kmo.overall)}, below {MIN_KMO:.2f}")
    if structure.efa is None:
        problems.append("no factors were extracted")
    shared = sorted(a.scale for a in structure.alignment.values() if a.shared_with)
    if shared:
        problems.append(f"{join_names(shared)} do not have a factor of their own")
    if problems:
        reason = "; ".join(problems)
        return CheckStatus("structure", label, "review", reason[0].upper() + reason[1:] + ".")
    return CheckStatus(
        "structure", label, "clear",
        f"KMO is {fmt(structure.kmo.overall)} and every scale has a factor of its own.",
    )  # fmt: skip


def robustness_status(robustness: RobustnessResult | None) -> CheckStatus:
    """Clear for "stable", Review for "sensitive", Problem for "unstable"."""
    label = "Robustness"
    if robustness is None:
        return CheckStatus("robustness", label, "not_checked", "No analysis was declared.")
    if robustness.verdict is None:
        return CheckStatus(
            "robustness", label, "not_checked",
            "The declared analysis could not be computed.",
        )  # fmt: skip
    status: Status = {"stable": "clear", "sensitive": "review", "unstable": "problem"}[
        robustness.verdict
    ]
    reasons = {
        "stable": "The declared result does not depend on excluding flagged respondents.",
        "sensitive": "Whether the declared result is significant depends on exclusions.",
        "unstable": "The declared result reverses direction when respondents are excluded.",
    }
    return CheckStatus("robustness", label, status, reasons[robustness.verdict])


def overall_verdict(results: Results) -> Verdict:
    """The verdict band: the worst check status, with a sentence naming what to review."""
    checks = [
        careless_status(results),
        reliability_status(results.reliability),
        structure_status(results.structure),
        robustness_status(results.robustness),
    ]
    worst = max(checks, key=lambda c: _SEVERITY[c.status]).status
    status: Status = "clear" if worst == "not_checked" else worst
    flagged = [c.label.lower() for c in checks if c.status in ("review", "problem")]
    if flagged:
        sentence = f"Look at {join_names(flagged)} before drawing conclusions."
        if status == "problem":
            sentence = (
                "The declared result reverses when flagged respondents are excluded. "
                f"Look at {join_names(flagged)} before drawing conclusions."
            )
    else:
        sentence = "None of the checks that ran raised a concern."
    not_run = [c.label.lower() for c in checks if c.status == "not_checked"]
    if not_run:
        sentence += f" Not checked: {join_names(not_run)}."
    return Verdict(status, HEADLINES[status], sentence, checks)


# --- Section sentences --------------------------------------------------------------------


def summary_sentence(results: Results) -> str:
    o = results.overview
    return (
        f"{fmt_count(o.n_respondents)} respondents, {o.n_items} questions in {o.n_scales} scales."
    )


def careless_sentence(results: Results) -> str:
    o = results.overview
    return (
        f"{fmt_count(o.n_flagged)} of {fmt_count(o.n_respondents)} respondents "
        f"({fmt_share(o.n_flagged, o.n_respondents)}) were flagged by at least one rule; "
        f"{fmt_count(o.n_flagged_two_rules)} "
        f"({fmt_share(o.n_flagged_two_rules, o.n_respondents)}) by two or more."
    )


def alpha_sentence(r: ScaleReliability) -> str:
    """Alpha with its CI, the 0.70 convention and the one-concept caveat."""
    if math.isnan(r.alpha):
        return f"Alpha could not be computed for {r.scale}."
    low, high = r.alpha_ci
    judgement = (
        "which is commonly treated as acceptable"
        if r.alpha >= ALPHA_ACCEPTABLE
        else f"which is below the {ALPHA_ACCEPTABLE:.2f} commonly treated as acceptable"
    )
    return (
        f"Alpha for {r.scale} is {fmt(r.alpha)} (95% CI {fmt(low)} to {fmt(high)}, "
        f"N = {fmt_count(r.n_used)}), {judgement}. {ALPHA_CAVEAT}"
    )


def structure_sentence(structure: StructureResults) -> str:
    if structure.skipped_reason is not None:
        return f"The factor analysis was not run: {structure.skipped_reason}"
    parts = [
        f"KMO = {fmt(structure.kmo.overall)} ({MIN_KMO:.2f} or more is the usual minimum for "
        "factor analysis).",
    ]
    if structure.parallel is not None:
        parts.append(
            f"Parallel analysis suggests {structure.parallel.n_suggested} factor"
            f"{'' if structure.parallel.n_suggested == 1 else 's'}."
        )
    if structure.efa is not None:
        own = sum(1 for a in structure.alignment.values() if not a.shared_with)
        source = (
            "as suggested" if structure.n_factors_source == "parallel analysis" else "as chosen"
        )
        parts.append(
            f"With {structure.n_factors} factors ({source}), {own} of "
            f"{len(structure.alignment)} scales have a factor of their own."
        )
    return " ".join(parts)


_TEST_WORDING = {
    "two_groups": "a comparison of two groups (t-test)",
    "correlation": "a correlation",
    "anova": "a comparison of {k} groups (one-way ANOVA)",
}


def sensitivity_sentence(s: SensitivityResult) -> str:
    """The smallest effect detectable with the target power, with its benchmark label."""
    test = _TEST_WORDING[s.test].format(k=s.details.get("k_groups", ""))
    if s.test == "two_groups":
        sizes = f"with groups of {fmt_count(s.details['n1'])} and {fmt_count(s.details['n2'])}"
    elif s.test == "anova":
        sizes = f"with {fmt_count(s.n_total)} respondents in equal groups"
    else:
        sizes = f"with {fmt_count(s.n_total)} respondents"
    symbol = {"d": "d", "r": "|r|", "f": "f"}[s.effect_measure]
    return (
        f"For {test} {sizes}, the smallest effect detected with {s.power:.0%} power at "
        f"α = {s.alpha:.2f} is {symbol} = {fmt(s.min_effect)} ({s.label} on Cohen's scale)."
    )


def analysis_description(robustness: RobustnessResult) -> str:
    a = robustness.analysis
    if isinstance(a, GroupComparison):
        return (
            f"the difference in {a.scale} between {a.group_column} = {a.group_a} and "
            f"{a.group_column} = {a.group_b}"
        )
    return f"the correlation between {a.scale_x} and {a.scale_y}"


def robustness_sentence(robustness: RobustnessResult) -> str:
    """The verdict in words, naming the variants that changed, plus the fixed caveat."""
    what = analysis_description(robustness)
    changed = join_names([VARIANT_LABELS[v].lower() for v in robustness.changed_variants])
    if robustness.verdict is None:
        text = f"The robustness check could not compute {what} on all respondents."
    elif robustness.verdict == "stable":
        text = (
            f"Stable: {what} keeps the same direction and significance in every exclusion variant."
        )
    elif robustness.verdict == "sensitive":
        text = (
            f"Sensitive to careless responses: whether {what} is significant changes when "
            f"{changed}."
        )
    else:
        text = f"Unstable: {what} is significant in the opposite direction when {changed}."
    return f"{text} {robustness.caveat}"


# --- fsQCA --------------------------------------------------------------------------------


def fsqca_sentence(f: FsqcaResults) -> str:
    """What was analysed and on how many respondents."""
    what = f"fsQCA of {f.spec.outcome} with the conditions {join_names(list(f.spec.conditions))}"
    if f.skipped_reason is not None:
        return f"The {what} was not run: {f.skipped_reason}"
    left_out = f" ({fmt_count(f.n_excluded)} without a score on every scale left out)"
    return f"The {what}, on {fmt_count(f.n_used)} respondents{left_out if f.n_excluded else ''}."


def necessity_sentence(f: FsqcaResults) -> str:
    """Which conditions pass the necessity threshold, with the fixed caveat."""
    threshold = fmt(f.spec.necessity_threshold)
    passing = [r.condition for r in f.necessity if r.passes]
    if passing:
        verb = "reaches" if len(passing) == 1 else "reach"
        return (
            f"{join_names(passing)} {verb} the necessity threshold (consistency of {threshold} "
            f"or more). {NECESSITY_CAVEAT}"
        )
    best = max(
        (r for r in f.necessity if not math.isnan(r.consistency)),
        key=lambda r: r.consistency,
        default=None,
    )
    highest = (
        f" The highest consistency is {fmt(best.consistency)} ({best.condition})."
        if best is not None
        else ""
    )
    return f"No condition or negation reaches the necessity threshold of {threshold}.{highest}"


def thresholds_text(spec: FsqcaSpec) -> str:
    """The truth-table thresholds in words."""
    cases = f"{spec.frequency_threshold} case{'s' if spec.frequency_threshold != 1 else ''}"
    return (
        f"at least {cases}, raw consistency of {fmt(spec.consistency_threshold)} or more and "
        f"PRI of {fmt(spec.pri_threshold)} or more"
    )


def truth_table_sentence(f: FsqcaResults) -> str:
    """How many rows were observed and passed, with the remainders and the 0.5 cases."""
    run = f.main
    table = run.truth_table
    observed = int((table["outcome"] != "?").sum())
    remainders = len(table) - observed
    text = (
        f"A row has outcome 1 when it has {thresholds_text(f.spec)}. {run.n_positive_rows} of "
        f"{observed} observed rows have outcome 1. {remainders} of {len(table)} possible rows "
        f"have too few cases (logical remainders) and are not shown."
    )
    if run.n_at_crossover:
        text += (
            f" {fmt_count(run.n_at_crossover)} respondents have a membership of exactly 0.5 in "
            "a condition and belong to no row; they still count in consistency and PRI."
        )
    return text


def solution_sentence(f: FsqcaResults) -> str:
    """Whether there is a solution, and how many models each solution has."""
    run = f.main
    if not run.has_solution:
        return (
            f"No truth-table row reached the thresholds ({thresholds_text(f.spec)}), so there "
            "is no solution: these conditions do not show a consistent sufficient combination "
            f"for {f.spec.outcome} in this sample."
        )
    parts = []
    for solution in (run.complex, run.parsimonious):
        n = len(solution.models)
        models = "one model" if n == 1 else f"{n} equally short models"
        parts.append(f"the {solution.kind} solution has {models}")
    return (
        f"{parts[0][0].upper()}{parts[0][1:]} and {parts[1]}. The parsimonious solution may "
        "use logical remainders (combinations nobody in the sample had), so it rests on "
        "assumptions about them."
    )


def run_label(kind: str, label: str) -> str:
    """Display name of a rerun (or of the main run, "all")."""
    return (VARIANT_LABELS if kind == "robustness" else CALIBRATION_LABELS).get(label, label)


def fsqca_check_status(check: FsqcaCheck) -> Status:
    """same -> clear, changed -> review, no solution -> review; not_checked when the main run
    has no solution (there are no paths to compare)."""
    if check.verdict is None or (check.verdict == "no solution" and "all" in check.named):
        return "not_checked"
    return "clear" if check.verdict == "same" else "review"


def fsqca_check_sentence(check: FsqcaCheck) -> str:
    """The verdict in words, naming the reruns behind it, plus the fixed caveat."""
    reruns = "every exclusion variant" if check.kind == "robustness" else "every anchor shift"
    names = join_names([run_label(check.kind, n).lower() for n in check.named if n != "all"])
    if check.verdict == "same":
        text = f"Same: the solution paths are identical in {reruns}."
    elif check.verdict == "changed":
        text = f"Changed: solution paths are added or removed with {names}."
    elif "all" in check.named:
        text = "No solution on all respondents, so there are no solution paths to compare."
        others = [c.run.label for c in check.comparisons if c.run.has_solution]
        if others:
            found = join_names([run_label(check.kind, n).lower() for n in others])
            text += f" A solution appears with {found}."
    else:
        text = f"No solution: no truth-table row reaches the thresholds with {names}."
        changed = [
            c.run.label for c in check.comparisons
            if c.changed and c.run.label not in check.named
        ]  # fmt: skip
        if changed:
            more = join_names([run_label(check.kind, n).lower() for n in changed])
            text += f" Paths also change with {more}."
    return f"{text} {check.caveat}"


def path_status_summary(run: FsqcaRun, statuses: dict[str, str]) -> str:
    """One cell of the reruns table: "no solution", "same" or the counts of changes."""
    if run.skipped_reason is not None:
        return "not run"
    if not run.has_solution:
        return "no solution"
    new = sum(s == "new" for s in statuses.values())
    missing = sum(s == "missing" for s in statuses.values())
    if not new and not missing:
        return "same"
    parts = [f"{new} new"] * bool(new) + [f"{missing} missing"] * bool(missing)
    return ", ".join(parts)


# --- Survey insights (v1.1) ---------------------------------------------------------------


def _quoted(item: ItemSummary) -> str:
    """A question as "code: text" when the text differs from the code."""
    return item.item if item.question == item.item else f"{item.item} (“{item.question}”)"


def highlights_sentence(d: Descriptives) -> str | None:
    """The highest- and lowest-rated questions, after reverse scoring."""
    if not d.highest or not d.lowest:
        return None
    by_code = {i.item: i for i in d.items}
    top, bottom = by_code[d.highest[0]], by_code[d.lowest[0]]
    return (
        f"The highest-rated question is {_quoted(top)} (mean {fmt(top.scored_mean)} on a "
        f"{d.scale_min}–{d.scale_max} scale); the lowest-rated is {_quoted(bottom)} (mean "
        f"{fmt(bottom.scored_mean)}). Means are after reverse scoring, so higher always means "
        "more of what the scale measures."
    )


def same_answer_sentence(d: Descriptives) -> str | None:
    """How many respondents gave the same answer to every question, if any did."""
    if d.n_same_answer == 0:
        return None
    return (
        f"{fmt_count(d.n_same_answer)} respondent{'' if d.n_same_answer == 1 else 's'} "
        f"({fmt_share(d.n_same_answer, d.n_respondents)}) gave the same answer to every "
        "question they answered; their ratings say nothing about individual questions."
    )


def flagged_shift_sentence(d: Descriptives) -> str:
    """Whether leaving out the respondents flagged by two or more rules moves the means."""
    if d.n_flagged_two_rules == 0:
        return (
            "No respondent was flagged by two or more rules, so the scale means include everyone."
        )
    shifts = [abs(s.shift) for s in d.scales if s.shift is not None]
    if not shifts:
        return "The scale means could not be compared without the flagged respondents."
    who = (
        f"the {fmt_count(d.n_flagged_two_rules)} respondent"
        f"{'' if d.n_flagged_two_rules == 1 else 's'} flagged by two or more rules"
    )
    largest = max(shifts)
    if largest >= 0.1:
        return (
            f"Leaving out {who} moves a scale mean by up to {fmt(largest)} points: report the "
            "means with and without them."
        )
    # A largest change that rounds to 0.00 would read "by more than 0.00 points".
    how_much = (
        "changes each scale mean by less than 0.01 points"
        if fmt(largest) == "0.00"
        else f"moves no scale mean by more than {fmt(largest)} points"
    )
    return f"Leaving out {who} {how_much}, so the averages do not depend on them."


# --- Limitations --------------------------------------------------------------------------


def limitations(results: Results) -> list[str]:
    """Limitations that apply to these results, always starting with the sampling warning."""
    items = [CONVENIENCE_SAMPLE]
    if results.prepared.durations_seconds is None:
        items.append(NO_DURATION)
    if not results.schema.attention_checks:
        items.append(NO_ATTENTION_CHECKS)
    d = getattr(results, "descriptives", None)
    if (
        d is not None
        and d.n_respondents
        and (d.n_same_answer / d.n_respondents >= SAME_ANSWER_WARNING_SHARE)
    ):
        items.append(SAME_ANSWER_INFLATES)
    flags = getattr(results, "flags", None)
    if flags is not None and "longstring" in flags.columns and len(flags):
        n_long = int(flags["longstring"].sum())
        if n_long / len(flags) >= LONGSTRING_COMMON_SHARE:
            run = longstring_threshold(
                len(results.schema.items), results.rules["longstring"]["share_of_items"]
            )
            items.append(longstring_common_sentence(fmt_share(n_long, len(flags)), run))
    s = results.structure
    small_n = s.n_used < MIN_N_STABLE or s.n_used < MIN_N_PER_ITEM * max(len(s.items), 1)
    low_kmo = s.kmo is not None and s.kmo.overall < MIN_KMO
    if s.skipped_reason is None and (small_n or low_kmo):
        why = []
        if small_n:
            why.append(f"only {fmt_count(s.n_used)} complete respondents")
        if low_kmo:
            why.append(f"KMO of {fmt(s.kmo.overall)}")
        items.append(f"Factor results may be unstable ({join_names(why)}).")
    if s.skipped_reason is None:
        items.append(PEARSON_LIMITATION)
    items += [FLAGS_ARE_HEURISTICS, CONSISTENCY_RULES_NOTE, COMPOSITE_NOTE, ITEM_ORDER_NOTE]
    if results.fsqca is not None and results.fsqca.skipped_reason is None:
        items += FSQCA_LIMITATIONS
    return items
