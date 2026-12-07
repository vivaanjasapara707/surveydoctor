"""Tests for flagging.py (Stage 3). Expected values are worked out by hand."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import pytest

from surveydoctor.careless import compute_indices
from surveydoctor.flagging import (
    COMPOSITE_INDICES,
    DEFAULT_RULES,
    VARIANT_NAMES,
    apply_flags,
    composite_bins,
    composite_score,
    correlation_upper_bound,
    flag_variants,
    longstring_threshold,
    merge_rules,
    top_share_mask,
)
from surveydoctor.io import load_csv, prepare_data
from surveydoctor.schema import SurveySchema
from tests.conftest import BFI_SCHEMA

NAN = np.nan
BENIGN = {
    "longstring": 2.0,
    "irv": 1.2,
    "mahalanobis": 20.0,
    "mahalanobis_p": 0.5,
    "even_odd": 0.8,
    "even_odd_sb": 0.89,
    "psychsyn": 0.7,
    "person_total": 0.6,
}


def indices_frame(*changes: dict[str, float]) -> pd.DataFrame:
    """One row per dict: benign values, with the given entries changed."""
    return pd.DataFrame([{**BENIGN, **change} for change in changes], dtype=float)


# ---------------------------------------------------------------------------- rules


class TestRules:
    def test_defaults_follow_the_blueprint(self):
        assert DEFAULT_RULES["longstring"]["share_of_items"] == 0.5
        assert DEFAULT_RULES["mahalanobis"]["p_below"] == 0.001
        assert DEFAULT_RULES["even_odd"]["r_below"] == 0.30
        assert DEFAULT_RULES["psychsyn"]["r_below"] == 0.0
        assert DEFAULT_RULES["person_total"]["r_below"] == 0.0
        assert DEFAULT_RULES["seconds_per_item"]["seconds_below"] == 2.0
        assert all(rule["enabled"] for rule in DEFAULT_RULES.values())
        # Decision 7 December 2026: correlation rules need 90% certainty by default.
        for name in ("even_odd", "psychsyn", "person_total"):
            assert DEFAULT_RULES[name]["certainty"] == 0.90

    def test_merge_overrides_without_changing_defaults(self):
        merged = merge_rules({"even_odd": {"r_below": 0.2}, "psychsyn": {"enabled": False}})
        assert merged["even_odd"]["r_below"] == 0.2
        assert merged["psychsyn"]["enabled"] is False
        assert merged["mahalanobis"] == DEFAULT_RULES["mahalanobis"]
        assert DEFAULT_RULES["even_odd"]["r_below"] == 0.30
        assert DEFAULT_RULES["psychsyn"]["enabled"] is True

    @pytest.mark.parametrize(
        ("rules", "message"),
        [
            ({"speed": {"enabled": True}}, "Unknown flag rule 'speed'"),
            ({"even_odd": {"cutoff": 0.2}}, "Unknown setting 'cutoff'"),
            ({"even_odd": {"r_below": "low"}}, "must be a number"),
            ({"even_odd": {"enabled": "yes"}}, "true or false"),
            ({"longstring": {"share_of_items": 0}}, "longstring share"),
            ({"mahalanobis": {"p_below": 1.5}}, "between 0 and 1"),
            ({"person_total": {"r_below": 2}}, "from -1 to 1"),
            ({"seconds_per_item": {"seconds_below": 0}}, "above 0"),
            ({"even_odd": {"certainty": 0.4}}, "certainty for rule 'even_odd'"),
            ({"psychsyn": {"certainty": 1.0}}, "from 0.5 to 0.999"),
            ({"person_total": {"certainty": True}}, "certainty"),
        ],
    )
    def test_bad_rules_raise_plain_messages(self, rules, message):
        with pytest.raises(ValueError, match=message):
            merge_rules(rules)

    @pytest.mark.parametrize(
        ("n_items", "share", "expected"),
        [(25, 0.5, 13), (10, 0.5, 5), (5, 0.5, 3), (10, 0.3, 3), (3, 0.1, 1), (4, 1.0, 4)],
    )
    def test_longstring_threshold_is_ceiling_of_share(self, n_items, share, expected):
        assert longstring_threshold(n_items, share) == expected

    def test_longstring_threshold_needs_items(self):
        with pytest.raises(ValueError):
            longstring_threshold(0)


# ---------------------------------------------------------------------------- certainty


class TestCorrelationCertainty:
    """Upper bound = tanh(atanh(r) + 1.6449 / sqrt(n - 3)) at 95% certainty, by hand:

    r = 0,    n = 7:  tanh(0 + 1.6449 / 2)          = tanh(0.8224)  = 0.6764
    r = -0.9, n = 12: tanh(-1.4722 + 1.6449 / 3)    = tanh(-0.9239) = -0.7278
    r = 0.1,  n = 4:  tanh(0.1003 + 1.6449 / 1)     = tanh(1.7452)  = 0.9408
    r = -0.5, n = 25: tanh(-0.5493 + 1.6449 / 4.69) = tanh(-0.1986) = -0.1961
    """

    def test_bound_at_the_default_90_percent(self):
        # z = 1.2816: r = -0.9, n = 12 -> tanh(-1.4722 + 0.4272) = -0.7799;
        # r = 0.1, n = 4 -> tanh(0.1003 + 1.2816) = 0.8814.
        bound = correlation_upper_bound(np.array([-0.9, 0.1]), np.array([12, 4]))
        np.testing.assert_allclose(bound, [-0.7799, 0.8814], atol=1e-4)

    def test_bound_by_hand(self):
        bound = correlation_upper_bound(
            np.array([0.0, -0.9, 0.1, -0.5]), np.array([7, 12, 4, 25]), 0.95
        )
        np.testing.assert_allclose(bound, [0.6764, -0.7278, 0.9408, -0.1961], atol=1e-4)

    def test_three_or_fewer_points_never_give_a_finite_bound(self):
        bound = correlation_upper_bound(np.array([-1.0, -0.99, 0.0]), np.array([3, 2, 0]))
        assert np.isinf(bound).all()

    def test_certainty_half_is_the_correlation_itself(self):
        r = np.array([-0.2, 0.4, NAN])
        np.testing.assert_array_equal(correlation_upper_bound(r, np.array([3, 4, 5]), 0.5), r)

    def test_missing_correlation_stays_missing(self):
        assert np.isnan(correlation_upper_bound(np.array([NAN]), np.array([10]))[0])

    def test_rule_fires_only_when_clearly_below(self):
        # Row 0: r = -0.9 over 12 scales, bound -0.780 < 0.30 -> fires.
        # Row 1: r = 0.1 over 4 scales, bound 0.881 -> does not fire, although 0.1 < 0.30.
        # Row 2: r = 0.1 over 3 scales -> can never fire.
        indices = indices_frame({"even_odd": -0.9}, {"even_odd": 0.1}, {"even_odd": 0.1})
        indices["even_odd_n"] = [12, 4, 3]
        flags = apply_flags(indices, n_items=20)
        assert flags["even_odd"].tolist() == [True, False, False]
        assert flags.at[0, "reasons"] == (
            "Even-odd r = -0.90 across 12 scales (90% upper bound -0.78, threshold < 0.30)"
        )

    def test_certainty_half_restores_the_plain_cut_off(self):
        indices = indices_frame({"even_odd": -0.9}, {"even_odd": 0.1}, {"even_odd": 0.1})
        indices["even_odd_n"] = [12, 4, 3]
        flags = apply_flags(indices, {"even_odd": {"certainty": 0.5}}, n_items=20)
        assert flags["even_odd"].tolist() == [True, True, True]
        assert flags.at[1, "reasons"] == "Even-odd r = 0.10 (threshold < 0.30)"

    def test_warns_when_no_one_can_be_flagged(self):
        indices = indices_frame({"even_odd": -0.9}, {"even_odd": 0.2})
        indices["even_odd_n"] = [3, 3]
        warnings: list[str] = []
        flags = apply_flags(indices, n_items=20, warnings=warnings)
        assert not flags["even_odd"].any()
        assert warnings == [
            "The even-odd flag rule could not flag anyone: every correlation rests on 3 or "
            "fewer scales, too few to tell a low value apart from chance. The index still "
            "counts in the composite score."
        ]

    def test_person_total_and_synonyms_use_their_own_counts(self):
        # Person-total r = -0.5 over 25 questions: bound -0.269 < 0 -> fires.
        # Synonyms r = -0.5 over 5 pairs: bound tanh(-0.5493 + 0.9062) = 0.343 -> no.
        indices = indices_frame({"person_total": -0.5, "psychsyn": -0.5})
        indices["person_total_n"] = [25]
        indices["psychsyn_n"] = [5]
        flags = apply_flags(indices, n_items=25)
        assert bool(flags.at[0, "person_total"]) is True
        assert bool(flags.at[0, "psychsyn"]) is False
        assert "across 25 questions" in flags.at[0, "reasons"]


# ---------------------------------------------------------------------------- apply_flags


class TestApplyFlags:
    def test_each_rule_and_its_boundary(self):
        indices = indices_frame(
            {"longstring": 13},  # 0: at the threshold (>=) -> flagged
            {"longstring": 12},  # 1: just below -> not flagged
            {"mahalanobis_p": 0.0005, "mahalanobis": 60.2},  # 2: flagged
            {"mahalanobis_p": 0.001},  # 3: p equal to threshold -> not flagged (strict)
            {"even_odd": 0.29},  # 4: flagged
            {"even_odd": 0.30},  # 5: equal -> not flagged
            {"psychsyn": -0.1, "person_total": -0.2},  # 6: two rules
            {"psychsyn": 0.0, "person_total": 0.0},  # 7: equal to 0 -> not flagged
        )
        flags = apply_flags(indices, n_items=25)
        assert flags["longstring"].tolist() == [1, 0, 0, 0, 0, 0, 0, 0]
        assert flags["mahalanobis"].tolist() == [0, 0, 1, 0, 0, 0, 0, 0]
        assert flags["even_odd"].tolist() == [0, 0, 0, 0, 1, 0, 0, 0]
        assert flags["psychsyn"].tolist() == [0, 0, 0, 0, 0, 0, 1, 0]
        assert flags["person_total"].tolist() == [0, 0, 0, 0, 0, 0, 1, 0]
        assert flags["n_rules_triggered"].tolist() == [1, 0, 1, 0, 1, 0, 2, 0]
        assert flags["flagged"].tolist() == [True, False, True, False, True, False, True, False]

    def test_reasons_are_readable(self):
        indices = indices_frame(
            {"longstring": 25, "mahalanobis_p": 1e-9, "mahalanobis": 98.24},
            {"mahalanobis_p": 0.0004, "mahalanobis": 51.0},
            {"even_odd": 0.123, "psychsyn": -0.25, "person_total": -0.051},
            {},
        )
        reasons = apply_flags(indices, n_items=25)["reasons"].tolist()
        assert reasons[0] == (
            "Longstring 25 (threshold 13); Mahalanobis D² 98.2, p < 0.001 (threshold p < 0.001)"
        )
        assert reasons[1] == "Mahalanobis D² 51.0, p < 0.001 (threshold p < 0.001)"
        assert reasons[2] == (
            "Even-odd r = 0.12 (threshold < 0.30); "
            "Psychometric synonyms r = -0.25 (threshold < 0.00); "
            "Person-total r = -0.05 (threshold < 0.00)"
        )
        assert reasons[3] == ""

    def test_p_value_shown_when_not_tiny(self):
        indices = indices_frame({"mahalanobis_p": 0.004, "mahalanobis": 40.0})
        flags = apply_flags(indices, {"mahalanobis": {"p_below": 0.01}}, n_items=25)
        assert flags.at[0, "reasons"] == "Mahalanobis D² 40.0, p = 0.004 (threshold p < 0.01)"

    def test_missing_index_value_never_flags(self):
        nan_row = {key: NAN for key in BENIGN}
        flags = apply_flags(indices_frame(nan_row, {"even_odd": 0.1}), n_items=25)
        assert flags.loc[0, ["longstring", "mahalanobis", "even_odd"]].tolist() == [0, 0, 0]
        assert not flags.at[0, "flagged"]
        assert flags.at[0, "reasons"] == ""
        assert flags.at[1, "flagged"]

    def test_disabled_rule_is_left_out(self):
        indices = indices_frame({"even_odd": 0.1})
        flags = apply_flags(indices, {"even_odd": {"enabled": False}}, n_items=25)
        assert "even_odd" not in flags
        assert not flags.at[0, "flagged"]

    def test_custom_thresholds(self):
        indices = indices_frame({"longstring": 4}, {"even_odd": 0.25})
        rules = {"longstring": {"share_of_items": 0.3}, "even_odd": {"r_below": 0.2}}
        flags = apply_flags(indices, rules, n_items=10)
        assert flags["longstring"].tolist() == [True, False]
        assert flags.at[0, "reasons"] == "Longstring 4 (threshold 3)"
        assert flags["even_odd"].tolist() == [False, False]

    def test_index_missing_for_everyone_is_left_out_with_warning(self):
        indices = indices_frame({"psychsyn": NAN}, {"psychsyn": NAN})
        warnings: list[str] = []
        flags = apply_flags(indices, n_items=25, warnings=warnings)
        assert "psychsyn" not in flags
        assert any("psychsyn flag rule was not applied" in w for w in warnings)

    def test_no_duration_column_means_no_speed_rule_and_no_warning(self):
        warnings: list[str] = []
        flags = apply_flags(indices_frame({}), n_items=25, warnings=warnings)
        assert "seconds_per_item" not in flags
        assert warnings == []

    def test_seconds_per_item_rule(self):
        indices = indices_frame({"seconds_per_item": 1.5}, {"seconds_per_item": 2.0})
        flags = apply_flags(indices, n_items=25)
        assert flags["seconds_per_item"].tolist() == [True, False]
        assert flags.at[0, "reasons"] == "1.5 seconds per item (threshold < 2)"

    def test_keeps_the_index(self):
        indices = indices_frame({"longstring": 25}, {}).set_axis([7, 42])
        flags = apply_flags(indices, n_items=25)
        assert flags.index.tolist() == [7, 42]
        assert flags.at[7, "flagged"]

    def test_no_rules_applied_flags_nobody(self):
        rules = {name: {"enabled": False} for name in DEFAULT_RULES}
        flags = apply_flags(indices_frame({"longstring": 25}), rules, n_items=25)
        assert flags["n_rules_triggered"].tolist() == [0]
        assert flags["flagged"].tolist() == [False]


# ---------------------------------------------------------------------------- composite


class TestCompositeScore:
    def test_by_hand(self):
        # longstring (high = careless):     1, 2, 3       -> ranks 1/3, 2/3, 1
        # person_total (low = careless):  0.5, 0.9, -0.1  -> oriented -0.5, -0.9, 0.1
        #                                                 -> ranks 2/3, 1/3, 1
        indices = pd.DataFrame({"longstring": [1.0, 2, 3], "person_total": [0.5, 0.9, -0.1]})
        expected = [(1 / 3 + 2 / 3) / 2, (2 / 3 + 1 / 3) / 2, 1.0]
        np.testing.assert_allclose(composite_score(indices), expected)

    def test_ties_share_the_average_rank(self):
        indices = pd.DataFrame({"longstring": [5.0, 5, 1, 9]})
        # sorted: 1 (rank 1), 5, 5 (ranks 2 and 3 -> 2.5), 9 (rank 4); divided by 4
        np.testing.assert_allclose(composite_score(indices), [0.625, 0.625, 0.25, 1.0])

    def test_missing_index_uses_the_others(self):
        indices = pd.DataFrame({"longstring": [1.0, 2, 3], "even_odd": [0.9, NAN, 0.1]})
        # longstring ranks 1/3, 2/3, 1; even_odd (low) over 2 values: 0.9 -> 0.5, 0.1 -> 1
        np.testing.assert_allclose(composite_score(indices), [(1 / 3 + 0.5) / 2, 2 / 3, 1.0])

    def test_only_composite_indices_count(self):
        base = pd.DataFrame({"longstring": [1.0, 2, 3]})
        extra = base.assign(
            irv=[0.0, 3.0, 1.0], mahalanobis_p=[0.9, 0.0, 0.5], even_odd_sb=[1.0, -1.0, 0.0]
        )
        pd.testing.assert_series_equal(composite_score(base), composite_score(extra))
        assert "irv" not in COMPOSITE_INDICES

    def test_index_missing_for_everyone_is_ignored(self):
        indices = pd.DataFrame({"longstring": [1.0, 2], "psychsyn": [NAN, NAN]})
        np.testing.assert_allclose(composite_score(indices), [0.5, 1.0])

    def test_no_indices_gives_nan(self):
        assert composite_score(pd.DataFrame({"irv": [1.0, 2.0]})).isna().all()

    def test_respondent_with_no_values_is_nan_and_range_is_0_to_1(self):
        indices = pd.DataFrame({"longstring": [1.0, NAN, 4, 2], "mahalanobis": [3.0, NAN, 1, 9]})
        score = composite_score(indices)
        assert np.isnan(score[1])
        assert score.drop(1).between(0, 1, inclusive="right").all()
        assert score.name == "composite"


# ---------------------------------------------------------------------------- variants


class TestVariants:
    def test_top_share_distinct_scores(self):
        scores = pd.Series(np.arange(20, dtype=float))
        assert top_share_mask(scores, 0.10).tolist() == [False] * 18 + [True, True]

    def test_top_share_rounds_up_and_keeps_ties(self):
        # 11 scores -> ceil(1.1) = 2; the 2nd highest (8) is tied, so three are selected.
        scores = pd.Series([1.0, 2, 3, 4, 5, 6, 7, 8, 8, 0, 9])
        mask = top_share_mask(scores, 0.10)
        assert scores[mask].sort_values().tolist() == [8.0, 8.0, 9.0]

    def test_top_share_ignores_missing(self):
        scores = pd.Series([NAN, 0.2, 0.9, NAN])
        assert top_share_mask(scores, 0.10).tolist() == [False, False, True, False]
        assert not top_share_mask(pd.Series([NAN, NAN]), 0.10).any()

    def test_top_share_invalid(self):
        with pytest.raises(ValueError):
            top_share_mask(pd.Series([1.0]), 0)

    def test_flag_variants(self):
        flags = pd.DataFrame({"n_rules_triggered": [0, 1, 2, 3, 0, 0, 0, 0, 0, 0]})
        composite = pd.Series([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95])
        variants = flag_variants(flags, composite)
        assert tuple(variants) == VARIANT_NAMES
        assert variants["any_rule"].tolist() == [0, 1, 1, 1, 0, 0, 0, 0, 0, 0]
        assert variants["two_rules"].tolist() == [0, 0, 1, 1, 0, 0, 0, 0, 0, 0]
        assert variants["composite_top10"].tolist() == [0] * 9 + [1]
        assert all(v.dtype == bool for v in variants.values())


# ---------------------------------------------------------------------------- bfi


def test_flags_on_bfi(bfi_csv_path):
    schema = SurveySchema.load(BFI_SCHEMA)
    prepared = prepare_data(load_csv(bfi_csv_path), schema)
    warnings: list[str] = []
    indices = compute_indices(prepared, schema, warnings=warnings)
    flags = apply_flags(indices, n_items=len(schema.items), warnings=warnings)
    composite = composite_score(indices)
    variants = flag_variants(flags, composite)

    # psychsyn finds only one pair at 0.60 on bfi, so its rule cannot be applied.
    assert "psychsyn" not in flags
    assert any("psychsyn flag rule was not applied" in w for w in warnings)
    assert {"longstring", "mahalanobis", "even_odd", "person_total"} <= set(flags.columns)
    assert flags.index.equals(indices.index)
    assert (flags["reasons"] != "").equals(flags["flagged"])
    assert composite.notna().all()
    assert composite.between(0, 1, inclusive="right").all()
    n_top = int(variants["composite_top10"].sum())
    assert n_top >= math.ceil(0.10 * len(composite))
    assert variants["two_rules"].sum() <= variants["any_rule"].sum()


def test_composite_bins_hand_checked() -> None:
    # 20 bins of width 0.05: 0 and 0.04 fall in bin 1, 0.05 in bin 2, 0.5 in bin 11, and 1
    # (the top edge) in the last bin; NaN is left out.
    scores = pd.Series([0.0, 0.04, 0.05, 0.5, 1.0, NAN])
    edges, counts = composite_bins(scores)
    assert len(edges) == 21 and edges[0] == 0.0 and edges[-1] == 1.0
    assert edges[1] == pytest.approx(0.05)
    expected = [0] * 20
    expected[0], expected[1], expected[10], expected[19] = 2, 1, 1, 1
    assert counts == expected
