"""Survey insights: what respondents said (BLUEPRINT §14, v1.1).

The other modules ask "can this data be trusted?". This one answers "what does it say?",
with descriptive statistics only: how each question was answered, each scale's mean with a
95% confidence interval, whether leaving out the most suspicious respondents moves those
means, the highest- and lowest-rated questions, and scale means by group (e.g. by course
or teacher).

No hypothesis tests are run here. Comparing many groups or questions with tests invites
false positives; the confidence intervals show the uncertainty instead, and the robustness
check (:mod:`surveydoctor.robustness`) is where one declared comparison is tested.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy import stats

from surveydoctor.io import PreparedData, scale_scores
from surveydoctor.schema import SurveySchema

# Groups smaller than this are listed with their size but without means: a mean of 2–4
# people is unstable, and in a small class it could identify the people who answered.
MIN_GROUP_SIZE = 5
# A column with more distinct values than this is not treated as a grouping (e.g. an ID).
MAX_GROUPS = 30
# At most this many grouping columns are summarised, in file order.
MAX_BREAKDOWNS = 10
# Questions listed as the highest and the lowest rated.
N_HIGHLIGHTS = 3


@dataclass
class MeanCI:
    """A mean with its 95% confidence interval (t distribution) and the n behind it."""

    n: int
    mean: float
    sd: float
    ci_low: float
    ci_high: float


@dataclass
class ItemSummary:
    """How one question was answered.

    ``mean`` and the shares use the answers as given; ``scored_mean`` is the mean after
    reverse scoring, so that higher always means more of what the scale measures.
    """

    item: str
    question: str
    scale: str | None
    reverse: bool
    n: int
    mean: float
    sd: float
    scored_mean: float
    counts: dict[int, int]
    share_low: float
    share_mid: float | None
    share_high: float


@dataclass
class ScaleSummary:
    """A scale's mean for all respondents and without those flagged by two or more rules."""

    scale: str
    all: MeanCI | None
    without_flagged: MeanCI | None
    shift: float | None


@dataclass
class GroupRow:
    value: str
    n: int
    #: Scale -> mean and CI; None when the group has fewer than MIN_GROUP_SIZE scores.
    means: dict[str, MeanCI | None]


@dataclass
class Breakdown:
    """Scale means by the values of one grouping column."""

    column: str
    label: str
    groups: list[GroupRow]
    n_small_groups: int
    n_missing: int


@dataclass
class Descriptives:
    scale_min: int
    scale_max: int
    midpoint: float
    items: list[ItemSummary]
    scales: list[ScaleSummary]
    highest: list[str]
    lowest: list[str]
    breakdowns: list[Breakdown]
    n_flagged_two_rules: int
    n_respondents: int = 0
    #: Respondents who gave the same answer to every question they answered (at least 3).
    n_same_answer: int = 0


def mean_ci(values: pd.Series, level: float = 0.95) -> MeanCI | None:
    """Mean with a t-based confidence interval: mean ± t(n−1) × sd / √n.

    Direction: none; this describes where answers sit. Limitations: the interval assumes
    independent respondents and a roughly normal sampling distribution of the mean, which
    holds well for scale means of 30 or more people and less well for small groups.
    Returns None without at least 2 values.
    """
    clean = values.dropna().astype(float)
    n = len(clean)
    if n < 2:
        return None
    mean = float(clean.mean())
    sd = float(clean.std(ddof=1))
    half = float(stats.t.ppf(0.5 + level / 2, n - 1)) * sd / math.sqrt(n)
    return MeanCI(n=n, mean=mean, sd=sd, ci_low=mean - half, ci_high=mean + half)


def _share(mask: pd.Series, n: int) -> float:
    return float(mask.sum()) / n if n else math.nan


def item_summaries(prepared: PreparedData, schema: SurveySchema) -> list[ItemSummary]:
    """Answer distribution and means for every question, in questionnaire order.

    The shares split answers at the scale midpoint (e.g. 3 on a 1–5 scale): below, at
    (only on scales with an odd number of points) and above. For a reverse-worded question
    a high share means agreement with the reversed wording.
    """
    midpoint = (schema.scale_min + schema.scale_max) / 2
    odd_points = midpoint == int(midpoint)
    scale_of = {item: scale for scale, items in schema.scales.items() for item in items}
    question_of = schema.question_text or {}
    reverse = set(schema.reverse_items)
    out = []
    for item in schema.items:
        raw = prepared.raw_items[item].dropna()
        n = len(raw)
        counts = {v: int((raw == v).sum()) for v in range(schema.scale_min, schema.scale_max + 1)}
        out.append(
            ItemSummary(
                item=item,
                question=question_of.get(item, item),
                scale=scale_of.get(item),
                reverse=item in reverse,
                n=n,
                mean=float(raw.mean()) if n else math.nan,
                sd=float(raw.std(ddof=1)) if n > 1 else math.nan,
                scored_mean=float(prepared.scored_items[item].mean()) if n else math.nan,
                counts=counts,
                share_low=_share(raw < midpoint, n),
                share_mid=_share(raw == midpoint, n) if odd_points else None,
                share_high=_share(raw > midpoint, n),
            )
        )
    return out


def scale_summaries(
    prepared: PreparedData, schema: SurveySchema, flagged_two_rules: pd.Series
) -> list[ScaleSummary]:
    """Each scale's mean (reverse-scored items, 80% of items answered) with its 95% CI, for
    all respondents and without those flagged by two or more rules.

    The shift shows whether the most suspicious respondents move the result; a small shift
    means the averages do not depend on them.
    """
    scores = scale_scores(prepared.scored_items, schema.scales)
    keep = ~flagged_two_rules.reindex(scores.index, fill_value=False)
    out = []
    for scale in schema.scales:
        everyone = mean_ci(scores[scale])
        cleaned = mean_ci(scores.loc[keep, scale])
        shift = (
            cleaned.mean - everyone.mean if everyone is not None and cleaned is not None else None
        )
        out.append(ScaleSummary(scale=scale, all=everyone, without_flagged=cleaned, shift=shift))
    return out


def _group_values(series: pd.Series) -> pd.Series:
    """Group labels as trimmed text; blanks become missing. Whole numbers stored as floats
    (2.0) are shown as 2."""

    def label(value: object) -> object:
        if value is None or (isinstance(value, float) and math.isnan(value)):
            return np.nan
        if isinstance(value, float) and value.is_integer():
            return str(int(value))
        text = str(value).strip()
        return text if text else np.nan

    return series.map(label)


def _sort_key(value: str) -> tuple[int, float, str]:
    try:
        return (0, float(value), value)
    except ValueError:
        return (1, 0.0, value.lower())


def eligible_group_columns(prepared: PreparedData, schema: SurveySchema) -> list[str]:
    """Columns that can split respondents into groups: not a question, not personal (those
    are already out of ``meta``), not the ID or a time column, with 2 to MAX_GROUPS distinct
    values and at least two groups of MIN_GROUP_SIZE or more respondents."""
    excluded = {schema.id_column, schema.duration_column, schema.start_column, schema.end_column}
    out = []
    for column in prepared.meta.columns:
        if column in excluded:
            continue
        values = _group_values(prepared.meta[column])
        sizes = values.value_counts()
        if 2 <= len(sizes) <= MAX_GROUPS and int((sizes >= MIN_GROUP_SIZE).sum()) >= 2:
            out.append(str(column))
    return out[:MAX_BREAKDOWNS]


def breakdown(
    prepared: PreparedData, schema: SurveySchema, column: str, scores: pd.DataFrame
) -> Breakdown:
    """Scale means with 95% CIs for every value of ``column``. Groups with fewer than
    MIN_GROUP_SIZE respondents are listed without means."""
    values = _group_values(prepared.meta[column])
    groups = []
    n_small = 0
    for value in sorted(values.dropna().unique(), key=_sort_key):
        members = values == value
        n = int(members.sum())
        means: dict[str, MeanCI | None] = {}
        for scale in schema.scales:
            group_scores = scores.loc[members, scale]
            means[scale] = (
                mean_ci(group_scores) if group_scores.notna().sum() >= MIN_GROUP_SIZE else None
            )
        if n < MIN_GROUP_SIZE:
            n_small += 1
        groups.append(GroupRow(value=str(value), n=n, means=means))
    label = (schema.question_text or {}).get(column, column)
    return Breakdown(
        column=column,
        label=label,
        groups=groups,
        n_small_groups=n_small,
        n_missing=int(values.isna().sum()),
    )


def same_answer_everywhere(prepared: PreparedData, schema: SurveySchema) -> int:
    """Respondents who gave one and the same answer to every question they answered (at
    least 3 answers), e.g. "3" to all 28 questions.

    Direction: more is worse. Such answers say nothing about individual questions, and when
    many respondents answer this way every question correlates with every other, so alpha
    and the factor structure look stronger and more uniform than the questions are.
    Limitations: an honest respondent can genuinely feel the same about everything,
    especially on short surveys.
    """
    raw = prepared.raw_items[schema.items]
    answered = raw.notna().sum(axis=1)
    return int(((raw.nunique(axis=1) == 1) & (answered >= 3)).sum())


def describe(
    prepared: PreparedData, schema: SurveySchema, flagged_two_rules: pd.Series
) -> Descriptives:
    """Every survey insight for one dataset (see the module docstring).

    Args:
        prepared: Output of :func:`surveydoctor.io.prepare_data`.
        schema: The survey schema.
        flagged_two_rules: True for respondents flagged by two or more rules (the
            ``two_rules`` exclusion variant).
    """
    items = item_summaries(prepared, schema)
    ranked = sorted(
        (i for i in items if not math.isnan(i.scored_mean)), key=lambda i: i.scored_mean
    )
    k = min(N_HIGHLIGHTS, len(ranked) // 2)
    scores = scale_scores(prepared.scored_items, schema.scales)
    return Descriptives(
        scale_min=schema.scale_min,
        scale_max=schema.scale_max,
        midpoint=(schema.scale_min + schema.scale_max) / 2,
        items=items,
        scales=scale_summaries(prepared, schema, flagged_two_rules),
        highest=[i.item for i in reversed(ranked[-k:])] if k else [],
        lowest=[i.item for i in ranked[:k]],
        breakdowns=[
            breakdown(prepared, schema, column, scores)
            for column in eligible_group_columns(prepared, schema)
        ],
        n_flagged_two_rules=int(flagged_two_rules.sum()),
        n_respondents=len(prepared.raw_items),
        n_same_answer=same_answer_everywhere(prepared, schema),
    )
