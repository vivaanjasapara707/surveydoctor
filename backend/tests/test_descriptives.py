"""Tests for descriptives.py (v1.1 survey insights). Expected values are worked out by hand
in the comments."""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from surveydoctor import text
from surveydoctor.descriptives import (
    MIN_GROUP_SIZE,
    describe,
    eligible_group_columns,
    item_summaries,
    mean_ci,
)
from surveydoctor.io import load_csv, prepare_data
from surveydoctor.pipeline import run_pipeline
from surveydoctor.schema import SurveySchema
from tests.conftest import BFI_CSV, BFI_SCHEMA


def small_survey(meta: dict[str, list] | None = None):
    """Six respondents, three 1–5 items; q3 is reverse-worded."""
    df = pd.DataFrame(
        {
            "q1": [1, 2, 3, 4, 5, 5],
            "q2": [2, 2, 3, 4, 4, 5],
            "q3": [5, 4, 3, 2, 1, 1],
            **(meta or {}),
        }
    )
    schema = SurveySchema(
        items=["q1", "q2", "q3"],
        scales={"S": ["q1", "q2", "q3"]},
        reverse_items=["q3"],
        scale_min=1,
        scale_max=5,
        question_text={"q1": "Clear explanations", "q2": "q2", "q3": "q3"},
    )
    return df, schema, prepare_data(df, schema)


class TestMeanCI:
    def test_matches_the_t_formula(self):
        # Values 2, 4, 6: mean 4, sd 2, n 3; t(0.975, 2) = 4.3027; half = 4.3027 × 2 / √3.
        result = mean_ci(pd.Series([2.0, 4.0, 6.0]))
        assert result.mean == 4.0 and result.sd == 2.0 and result.n == 3
        half = 4.302652729911275 * 2 / math.sqrt(3)
        assert result.ci_low == pytest.approx(4 - half)
        assert result.ci_high == pytest.approx(4 + half)

    def test_needs_two_values(self):
        assert mean_ci(pd.Series([3.0, np.nan])) is None


class TestItemSummaries:
    def test_counts_and_shares_split_at_the_midpoint(self):
        _, schema, prepared = small_survey()
        q1 = item_summaries(prepared, schema)[0]
        # Answers 1,2,3,4,5,5: below 3 → 2 of 6, at 3 → 1, above → 3.
        assert q1.counts == {1: 1, 2: 1, 3: 1, 4: 1, 5: 2}
        assert q1.share_low == pytest.approx(2 / 6)
        assert q1.share_mid == pytest.approx(1 / 6)
        assert q1.share_high == pytest.approx(3 / 6)
        assert q1.mean == pytest.approx(20 / 6)
        assert q1.question == "Clear explanations"

    def test_reverse_items_keep_raw_shares_and_a_scored_mean(self):
        _, schema, prepared = small_survey()
        q3 = item_summaries(prepared, schema)[2]
        # Raw 5,4,3,2,1,1 → mean 16/6; scored 6 − x → 1,2,3,4,5,5 → mean 20/6.
        assert q3.reverse
        assert q3.mean == pytest.approx(16 / 6)
        assert q3.scored_mean == pytest.approx(20 / 6)

    def test_even_point_scales_have_no_middle_share(self):
        df = pd.DataFrame({"a": [1, 2, 3, 4], "b": [4, 3, 2, 1]})
        schema = SurveySchema(
            items=["a", "b"], scales={"S": ["a", "b"]}, reverse_items=[], scale_min=1, scale_max=4
        )
        a = item_summaries(prepare_data(df, schema), schema)[0]
        assert a.share_mid is None
        assert a.share_low == 0.5 and a.share_high == 0.5


class TestDescribe:
    def test_scale_means_with_and_without_flagged(self):
        _, schema, prepared = small_survey()
        flagged = pd.Series([False, False, False, False, False, True])
        d = describe(prepared, schema, flagged)
        # Scored rows: (1,2,1)/3, (2,2,2)/3, 3, (4,4,4)/3, (5,4,5)/3, (5,5,5)/3.
        scores = [4 / 3, 2, 3, 4, 14 / 3, 5]
        summary = d.scales[0]
        assert summary.all.mean == pytest.approx(np.mean(scores))
        assert summary.without_flagged.mean == pytest.approx(np.mean(scores[:5]))
        assert summary.shift == pytest.approx(np.mean(scores[:5]) - np.mean(scores))
        assert d.n_flagged_two_rules == 1

    def test_highest_and_lowest_rated_after_reverse_scoring(self):
        _, schema, prepared = small_survey()
        d = describe(prepared, schema, pd.Series(False, index=range(6)))
        # Scored means: q1 20/6, q2 20/6, q3 20/6 → three ties, one highlight each side.
        assert len(d.highest) == 1 and len(d.lowest) == 1

    def test_group_breakdowns_need_two_groups_of_five(self):
        meta = {"course": ["A"] * 3 + ["B"] * 3, "row_id": list("abcdef")}
        _, schema, prepared = small_survey(meta)
        # Two groups of 3: below the minimum, so no breakdown; row_id has 6 groups of 1.
        assert eligible_group_columns(prepared, schema) == []

    def test_small_groups_are_listed_without_means(self):
        rng = np.random.default_rng(1)
        n = 13
        df = pd.DataFrame(
            {
                "q1": rng.integers(1, 6, n),
                "q2": rng.integers(1, 6, n),
                "course": ["A"] * 6 + ["B"] * 5 + ["C"] * 2,
                "email": [f"p{i}@example.com" for i in range(n)],
            }
        )
        schema = SurveySchema(
            items=["q1", "q2"], scales={"S": ["q1", "q2"]}, reverse_items=[], scale_min=1,
            scale_max=5,
        )  # fmt: skip
        prepared = prepare_data(df, schema)
        d = describe(prepared, schema, pd.Series(False, index=df.index))
        # The email column is personal and never offered as a grouping.
        assert [b.column for b in d.breakdowns] == ["course"]
        groups = {g.value: g for g in d.breakdowns[0].groups}
        assert groups["A"].n == 6 and groups["A"].means["S"] is not None
        assert groups["C"].n == 2 and groups["C"].means["S"] is None
        assert d.breakdowns[0].n_small_groups == 1
        assert MIN_GROUP_SIZE == 5

    def test_numeric_groups_sort_as_numbers(self):
        rng = np.random.default_rng(2)
        groups = ["10"] * 5 + ["2"] * 5 + ["1"] * 5
        df = pd.DataFrame(
            {"q1": rng.integers(1, 6, 15), "q2": rng.integers(1, 6, 15), "section": groups}
        )
        schema = SurveySchema(
            items=["q1", "q2"], scales={"S": ["q1", "q2"]}, reverse_items=[], scale_min=1,
            scale_max=5,
        )  # fmt: skip
        d = describe(prepare_data(df, schema), schema, pd.Series(False, index=df.index))
        assert [g.value for g in d.breakdowns[0].groups] == ["1", "2", "10"]


class TestSentences:
    def test_shift_sentence(self):
        _, schema, prepared = small_survey()
        none = describe(prepared, schema, pd.Series(False, index=range(6)))
        assert text.flagged_shift_sentence(none).startswith("No respondent was flagged")
        one = describe(prepared, schema, pd.Series([False] * 5 + [True]))
        # The shift here is large (a sixth of the data), so the sentence says to report both.
        assert "report the means with and without them" in text.flagged_shift_sentence(one)

    def test_shift_sentence_for_small_changes(self):
        """A largest change that rounds to 0.00 never reads "by more than 0.00 points"."""
        _, schema, prepared = small_survey()
        one = describe(prepared, schema, pd.Series([False] * 5 + [True]))
        with_shift = lambda shift: replace(  # noqa: E731
            one, scales=[replace(s, shift=shift) for s in one.scales]
        )
        assert text.flagged_shift_sentence(with_shift(0.004)).endswith(
            "changes each scale mean by less than 0.01 points, so the averages do not depend "
            "on them."
        )
        assert "moves no scale mean by more than 0.03 points" in text.flagged_shift_sentence(
            with_shift(-0.03)
        )


def test_bfi_insights():
    if not BFI_CSV.exists():
        pytest.skip("data/sample/bfi.csv not found")
    schema = SurveySchema.load(BFI_SCHEMA)
    results = run_pipeline(load_csv(BFI_CSV), schema)
    d = results.descriptives
    assert [s.scale for s in d.scales] == list(schema.scales)
    assert d.n_flagged_two_rules == results.overview.n_flagged_two_rules == 9
    # gender (2 values) and education (5 values) qualify; age (64 values) and id do not.
    assert [b.column for b in d.breakdowns] == ["gender", "education"]
    assert sum(g.n for g in d.breakdowns[0].groups) == 2800
    assert d.breakdowns[1].n_missing == 223
    assert all(abs(s.shift) < 0.1 for s in d.scales)
    assert "changes each scale mean by less than 0.01 points" in text.flagged_shift_sentence(d)


class TestSameAnswer:
    def test_counts_respondents_with_one_answer_everywhere(self):
        df = pd.DataFrame(
            {
                "q1": [3, 3, 1, 5, np.nan],
                "q2": [3, 3, 2, 5, 4],
                "q3": [3, np.nan, 3, 5, 4],
                "q4": [3, 3, 4, 5, np.nan],
            }
        )
        schema = SurveySchema(
            items=["q1", "q2", "q3", "q4"], scales={"S": ["q1", "q2", "q3", "q4"]},
            reverse_items=[], scale_min=1, scale_max=5,
        )  # fmt: skip
        d = describe(prepare_data(df, schema), schema, pd.Series(False, index=df.index))
        # Rows 0 (all 3), 1 (3,3,3 with one blank) and 3 (all 5) count; row 4 has only two
        # answers, too few to tell.
        assert d.n_same_answer == 3 and d.n_respondents == 5
        assert text.same_answer_sentence(d) == (
            "3 respondents (60.0%) gave the same answer to every question they answered; "
            "their ratings say nothing about individual questions."
        )

    def test_none_gives_no_sentence(self):
        df = pd.DataFrame({"q1": [1, 2, 4], "q2": [2, 3, 5], "q3": [3, 4, 4]})
        schema = SurveySchema(
            items=["q1", "q2", "q3"], scales={"S": ["q1", "q2", "q3"]}, reverse_items=[],
            scale_min=1, scale_max=5,
        )  # fmt: skip
        d = describe(prepare_data(df, schema), schema, pd.Series(False, index=df.index))
        assert d.n_same_answer == 0 and text.same_answer_sentence(d) is None


def test_course_feedback_sample_warns_about_inflated_alpha():
    """The UCI course-feedback sample: about half the students gave one answer to all 28
    questions, which inflates alpha; the limitations say so."""
    csv_path = BFI_CSV.parent / "course_feedback.csv"
    if not csv_path.exists():
        pytest.skip("data/sample/course_feedback.csv not found")
    schema = SurveySchema.load(BFI_CSV.parent / "course_feedback_schema.json")
    results = run_pipeline(load_csv(csv_path), schema)
    d = results.descriptives
    assert d.n_respondents == 5820
    assert d.n_same_answer == 2985
    assert text.SAME_ANSWER_INFLATES in text.limitations(results)
    assert [b.column for b in d.breakdowns] == [
        "Instructor", "Course", "Repeat", "Attendance", "Difficulty",
    ]  # fmt: skip
    # Codes Q1–Q28 stand for the long headers, so the highlights quote the question text.
    assert "“The Instructor arrived on time for classes.”" in text.highlights_sentence(d)
