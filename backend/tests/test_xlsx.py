"""Tests for reading Excel workbooks (io.load_xlsx, 7 December 2026). Workbooks are built in
memory with openpyxl; expected values are written out by hand."""

from __future__ import annotations

import datetime
import io
import zipfile

import openpyxl
import pandas as pd
import pytest

import surveydoctor.io as sio
from surveydoctor.io import DataError, load_csv, load_xlsx


def workbook_bytes(
    rows: list[list[object]], extra_sheet: list[list[object]] | None = None
) -> bytes:
    workbook = openpyxl.Workbook()
    for row in rows:
        workbook.active.append(row)
    if extra_sheet is not None:
        second = workbook.create_sheet("Other")
        for row in extra_sheet:
            second.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def test_cells_become_the_text_a_csv_would_hold() -> None:
    started = datetime.datetime(2026, 11, 3, 9, 5, 7)
    data = workbook_bytes(
        [
            ["ID", "Start time", "Q1", "Q2", "Note"],
            [1, started, 4.0, "Agree", None],
            [2, started, 3, "Strongly agree", 2.5],
        ]
    )
    df = load_xlsx(data)
    assert list(df.columns) == ["ID", "Start time", "Q1", "Q2", "Note"]
    assert df["ID"].tolist() == ["1", "2"]
    assert df["Start time"].tolist() == ["2026-11-03 09:05:07"] * 2
    assert df["Q1"].tolist() == ["4", "3"]  # 4.0 is written without ".0"
    assert df["Q2"].tolist() == ["Agree", "Strongly agree"]
    assert pd.isna(df["Note"].iloc[0]) and df["Note"].iloc[1] == "2.5"


def test_same_table_as_the_csv() -> None:
    rows = [["id", "q1", "q2"], ["a", "Agree", 5], ["b", None, "NA"]]
    from_xlsx = load_xlsx(workbook_bytes(rows))
    from_csv = load_csv(b"id,q1,q2\na,Agree,5\nb,,NA\n")
    pd.testing.assert_frame_equal(from_xlsx, from_csv)


def test_empty_rows_are_skipped_and_only_the_first_sheet_is_read() -> None:
    rows = [["q1", "q2"], [None, None], [1, 2], [None, None], [3, 4]]
    df = load_xlsx(workbook_bytes(rows, extra_sheet=[["other"], ["x"]]))
    assert df.to_dict("list") == {"q1": ["1", "3"], "q2": ["2", "4"]}


def test_row_limit_counts_every_response() -> None:
    rows = [["q1"]] + [[i] for i in range(12)]
    with pytest.raises(DataError, match="The file has 12 responses; the limit is 10"):
        load_xlsx(workbook_bytes(rows), max_rows=10)
    assert len(load_xlsx(workbook_bytes(rows), max_rows=12)) == 12


def test_a_zip_that_is_not_a_workbook_is_refused() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("readme.txt", "hello")
    with pytest.raises(DataError, match="not an Excel workbook"):
        load_xlsx(buffer.getvalue())


def test_broken_zip_is_refused() -> None:
    with pytest.raises(DataError, match="could not be opened"):
        load_xlsx(b"PK\x03\x04not really a zip")


def test_a_workbook_that_unpacks_too_large_is_refused(monkeypatch) -> None:
    monkeypatch.setattr(sio, "XLSX_MAX_UNPACKED_BYTES", 1000)
    with pytest.raises(DataError, match="too large once unpacked"):
        load_xlsx(workbook_bytes([["q1"], [1]]))


def test_empty_first_sheet_is_refused() -> None:
    with pytest.raises(DataError, match="first worksheet is empty"):
        load_xlsx(workbook_bytes([]))
