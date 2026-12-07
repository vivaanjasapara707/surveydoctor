"""Tests for the v1.1 inputs (BLUEPRINT §14): attention checks, completion time from start
and end timestamps, and the attention-check flag rule."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import pytest

from surveydoctor.flagging import apply_flags, merge_rules
from surveydoctor.io import durations_from_timestamps, prepare_data
from surveydoctor.pipeline import run_pipeline
from surveydoctor.report import rule_description, rule_status
from surveydoctor.schema import SchemaError, SurveySchema

BASE = dict(
    items=["q1", "q2", "q3", "q4"],
    scales={"S": ["q1", "q2", "q3", "q4"]},
    reverse_items=[],
    scale_min=1,
    scale_max=5,
)


class TestSchema:
    def test_attention_checks_and_times_are_accepted(self):
        schema = SurveySchema(
            **BASE, attention_checks={"check": 4}, start_column="Start", end_column="End"
        )
        assert schema.to_dict()["attention_checks"] == {"check": 4}
        assert SurveySchema.from_json(schema.to_json()) == schema

    @pytest.mark.parametrize(
        ("extra", "message"),
        [
            ({"attention_checks": {"q1": 4}}, "is also selected as an item"),
            ({"attention_checks": {"check": 9}}, "outside the scale range 1–5"),
            ({"attention_checks": {"check": "4"}}, "must be a whole number"),
            ({"start_column": "Start"}, "Give both a start-time and an end-time column"),
            (
                {"start_column": "Start", "end_column": "End", "duration_column": "Secs"},
                "not both",
            ),
            ({"start_column": "T", "end_column": "T"}, "more than one role"),
            (
                {"id_column": "Start", "start_column": "Start", "end_column": "End"},
                "more than one role",
            ),
            ({"start_column": "q1", "end_column": "End"}, "is also selected as an item"),
        ],
    )
    def test_invalid_settings_are_explained(self, extra, message):
        with pytest.raises(SchemaError, match=message):
            SurveySchema(**BASE, **extra)

    def test_old_schemas_still_load(self):
        # A schema saved before v1.1 has none of the new fields.
        schema = SurveySchema.from_dict(dict(BASE))
        assert schema.attention_checks is None and schema.start_column is None


class TestTimestamps:
    def test_microsoft_forms_style_times(self):
        start = pd.Series(["9/14/2026 10:02:33", "9/14/2026 10:05:10", None], name="Start time")
        end = pd.Series(["9/14/2026 10:04:03", "9/14/2026 10:05:40", "9/14/2026 10:09:00"])
        end.name = "Completion time"
        seconds, issue = durations_from_timestamps(start, end)
        assert seconds.tolist()[:2] == [90.0, 30.0]
        assert math.isnan(seconds.iloc[2])
        assert issue.count == 1 and "Start time" in issue.message

    def test_day_first_dates_are_read_day_first(self):
        # 14/09 can only be day-first; reading it month-first would leave it unparsed.
        start = pd.Series(["14/09/2026 23:58:00", "15/09/2026 08:00:00"])
        end = pd.Series(["15/09/2026 00:03:00", "15/09/2026 08:10:00"])
        seconds, issue = durations_from_timestamps(start, end)
        assert seconds.tolist() == [300.0, 600.0]
        assert issue is None

    def test_end_before_start_is_unusable(self):
        seconds, issue = durations_from_timestamps(
            pd.Series(["2026-09-14 10:10:00"], name="s"),
            pd.Series(["2026-09-14 10:00:00"], name="e"),
        )
        assert math.isnan(seconds.iloc[0]) and issue.count == 1


def survey_with_checks():
    df = pd.DataFrame(
        {
            "q1": [4, 5, 2, 3, 4, 1],
            "q2": [4, 4, 2, 3, 5, 1],
            "q3": [5, 4, 1, 3, 4, 2],
            "q4": [4, 5, 2, 2, 4, 1],
            "check": ["Agree", "agree ", "Strongly disagree", None, "Agree", "Maybe"],
            "Start": ["2026-09-14 10:00:00"] * 6,
            "End": ["2026-09-14 10:02:00"] * 5 + ["2026-09-14 10:00:04"],
        }
    )
    schema = SurveySchema(
        **BASE,
        attention_checks={"check": 4},
        start_column="Start",
        end_column="End",
        label_map={"strongly disagree": 1, "disagree": 2, "neutral": 3, "agree": 4,
                   "strongly agree": 5},
    )  # fmt: skip
    return df, schema


class TestPrepareAndFlag:
    def test_attention_answers_use_the_label_map(self):
        df, schema = survey_with_checks()
        prepared = prepare_data(df, schema)
        # "Agree" and "agree " pass; "Strongly disagree" and "Maybe" (not on the scale) fail;
        # the blank is neither.
        assert prepared.attention["check"].tolist()[:3] == [0.0, 0.0, 1.0]
        assert math.isnan(prepared.attention["check"].iloc[3])
        assert prepared.attention["check"].tolist()[4:] == [0.0, 1.0]
        assert "check" not in prepared.meta.columns
        assert any(i.kind == "attention_blank" and i.count == 1 for i in prepared.issues)
        # 120 s for everyone except the last respondent (4 s).
        assert prepared.durations_seconds.tolist() == [120.0] * 5 + [4.0]

    def test_rule_flags_failures_with_a_reason(self):
        df, schema = survey_with_checks()
        results = run_pipeline(df, schema)
        flags = results.flags
        assert flags["attention_check"].tolist() == [False, False, True, False, False, True]
        assert "Failed 1 of 1 attention check" in flags.loc[2, "reasons"]
        # 4 s over 4 items = 1 s per item: below the 2 s threshold.
        assert flags.loc[5, "seconds_per_item"]
        assert rule_status(results, "attention_check") == "applied"
        assert rule_status(results, "seconds_per_item") == "applied"

    def test_rule_is_skipped_quietly_without_checks(self):
        df, schema = survey_with_checks()
        plain = SurveySchema(**BASE)
        results = run_pipeline(df.drop(columns=["check", "Start", "End"]), plain)
        assert "attention_check" not in results.flags.columns
        assert not any("attention" in w for w in results.warnings)
        assert (
            rule_status(results, "attention_check") == "not applied (no attention checks declared)"
        )
        # One scale: even-odd consistency cannot be computed, and the status says why.
        assert rule_status(results, "even_odd").startswith(
            "not applied (it needs at least 3 scales"
        )

    def test_threshold_setting(self):
        assert rule_description("attention_check", {"failures_at_least": 2}, 10) == (
            "2 or more attention checks answered other than instructed"
        )
        with pytest.raises(ValueError, match="whole number of at least 1"):
            merge_rules({"attention_check": {"failures_at_least": 0}})
        indices = pd.DataFrame({"attention_failed": [0.0, 1.0, 2.0, np.nan],
                                "attention_answered": [2.0, 2.0, 2.0, 0.0]})  # fmt: skip
        flags = apply_flags(indices, {"attention_check": {"failures_at_least": 2}}, n_items=4)
        assert flags["attention_check"].tolist() == [False, False, True, False]
