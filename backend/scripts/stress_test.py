"""Stress test at the API's limits (BLUEPRINT §14): 50,000 respondents.

Builds a 50,000-row file by resampling bfi respondents (with replacement, fixed seed), adds
start/end times and an attention check, then times the full pipeline and an /api/analyze
request through the real FastAPI app, and reports the process's peak memory. Render's free
web service has 512 MB, so peak memory must stay well below that.

Run from backend/:  python scripts/stress_test.py [--rows 50000] [--fsqca]
Nothing is written to disk.
"""

from __future__ import annotations

import argparse
import ctypes
import io
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from api.main import MAX_UPLOAD_BYTES, create_app  # noqa: E402
from surveydoctor.fsqca import FsqcaSpec  # noqa: E402
from surveydoctor.io import load_csv  # noqa: E402
from surveydoctor.pipeline import run_pipeline  # noqa: E402
from surveydoctor.schema import SurveySchema  # noqa: E402

SAMPLE = Path(__file__).resolve().parents[1] / "data" / "sample"


def peak_memory_mb() -> float | None:
    """Peak working set of this process in MB (Windows), or peak RSS (Linux/macOS)."""
    if sys.platform == "win32":

        class Counters(ctypes.Structure):
            _fields_ = [
                ("cb", ctypes.c_ulong),
                ("PageFaultCount", ctypes.c_ulong),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = Counters()
        counters.cb = ctypes.sizeof(Counters)
        # 64-bit handles do not fit ctypes' default int, so declare the real types.
        kernel32, psapi = ctypes.windll.kernel32, ctypes.windll.psapi
        kernel32.GetCurrentProcess.restype = ctypes.c_void_p
        psapi.GetProcessMemoryInfo.argtypes = [
            ctypes.c_void_p, ctypes.POINTER(Counters), ctypes.c_ulong,
        ]  # fmt: skip
        handle = kernel32.GetCurrentProcess()
        if psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
            return counters.PeakWorkingSetSize / 2**20
        return None
    import resource

    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return peak / 2**20 if sys.platform == "darwin" else peak / 1024


def big_survey(rows: int) -> tuple[pd.DataFrame, SurveySchema]:
    bfi = pd.read_csv(SAMPLE / "bfi.csv")
    rng = np.random.default_rng(0)
    df = bfi.sample(n=rows, replace=True, random_state=0).reset_index(drop=True)
    df["id"] = np.arange(rows)
    offsets = pd.to_timedelta(rng.integers(0, 86_400, rows), "s")
    start = pd.Timestamp("2026-09-14 09:00:00") + offsets
    df["Start time"] = start.strftime("%m/%d/%Y %H:%M:%S")
    df["Completion time"] = (start + pd.to_timedelta(rng.integers(30, 900, rows), "s")).strftime(
        "%m/%d/%Y %H:%M:%S"
    )
    df["Check"] = np.where(rng.random(rows) < 0.97, 5, rng.integers(1, 7, rows))
    schema_data = json.loads((SAMPLE / "bfi_schema.json").read_text(encoding="utf-8"))
    schema_data |= {
        "start_column": "Start time",
        "end_column": "Completion time",
        "attention_checks": {"Check": 5},
    }
    return df, SurveySchema.from_dict(schema_data)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--rows", type=int, default=50_000)
    parser.add_argument("--fsqca", action="store_true", help="also run the fsQCA reruns")
    parser.add_argument(
        "--api-only",
        action="store_true",
        help="skip the direct pipeline run, so peak memory is that of one API request",
    )
    args = parser.parse_args()
    print(f"Memory after loading the libraries: {peak_memory_mb():.0f} MB")

    df, schema = big_survey(args.rows)
    csv_bytes = df.to_csv(index=False).encode("utf-8")
    print(f"File: {args.rows:,} rows, {len(csv_bytes) / 2**20:.1f} MB "
          f"(limit {MAX_UPLOAD_BYTES / 2**20:.0f} MB)")  # fmt: skip
    spec = (
        FsqcaSpec("Neuroticism", ("Agreeableness", "Conscientiousness", "Extraversion", "Openness"))
        if args.fsqca
        else None
    )

    del df
    if not args.api_only:
        start = time.perf_counter()
        results = run_pipeline(load_csv(io.BytesIO(csv_bytes)), schema, fsqca_spec=spec)
        print(f"Pipeline: {time.perf_counter() - start:.1f} s; flagged "
              f"{results.overview.n_flagged:,}; attention failures flagged "
              f"{int(results.flags['attention_check'].sum()):,}")  # fmt: skip
        del results

    client = TestClient(create_app())
    fields = {"schema": schema.to_json()}
    if spec is not None:
        fields["fsqca"] = json.dumps({"outcome": spec.outcome, "conditions": list(spec.conditions)})
    start = time.perf_counter()
    response = client.post(
        "/api/analyze", files={"file": ("big.csv", csv_bytes, "text/csv")}, data=fields
    )
    elapsed = time.perf_counter() - start
    print(f"API /api/analyze: HTTP {response.status_code} in {elapsed:.1f} s; "
          f"response {len(response.content) / 2**20:.1f} MB")  # fmt: skip
    peak = peak_memory_mb()
    print(f"Peak memory of this process: {peak:.0f} MB" if peak else "Peak memory: unknown")


if __name__ == "__main__":
    main()
