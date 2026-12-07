"""The SurveyDoctor HTTP API (BLUEPRINT §7.11): a thin layer over surveydoctor.pipeline.

Run locally from ``backend/``: ``uvicorn api.main:app --reload``, then open
http://localhost:8000/docs.

Stateless by design: each request carries the survey file (and the schema and settings), is
processed in memory, and is discarded. Nothing is written to disk: uploads are kept in
memory up to the size limit (Starlette would otherwise spool files over 1 MB to a temporary
file). Limits: 10 MB per file, and 50,000 responses unless MAX_ROWS sets fewer. Files may be
CSV or Excel workbooks (.xlsx, first worksheet).

Settings that are structured (schema, rules, analysis, fsQCA) are sent as JSON text in
multipart form fields next to the file, because a file upload cannot carry a JSON body.
"""

from __future__ import annotations

import json
import math
import os
import re
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Annotated, Any, Literal

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, TypeAdapter, ValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.formparsers import MultiPartParser
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from api import convert
from api import models as m
from api.errors import (
    FIELD_NAMES,
    INTERNAL_ERROR_MESSAGE,
    ApiError,
    api_error_handler,
    error_response,
    http_error_handler,
    log_unexpected,
    request_validation_handler,
    validation_message,
)
from surveydoctor import __version__
from surveydoctor.flagging import merge_rules
from surveydoctor.io import (
    XLS_MAGIC,
    XLSX_MAGIC,
    DataError,
    load_csv,
    load_xlsx,
    too_many_rows_message,
)
from surveydoctor.pipeline import Results, run_pipeline
from surveydoctor.report import build_report, respondent_table
from surveydoctor.schema import SchemaError, SurveySchema

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ROW_LIMIT_CEILING = 50_000


def max_rows_from_env() -> int:
    """MAX_ROWS: the most responses one file may have (default and ceiling 50,000; at least
    100).

    Render's servers have 512 MB of memory. On Linux an analysis peaks at about 336 MB with
    25,000 rows and 468 MB with 50,000 (scripts/stress_test.py --api-only, 7 December 2026),
    so the hosted service sets 25,000 (render.yaml).
    """
    value = os.environ.get("MAX_ROWS", "").strip()
    if not value.isdigit():
        return ROW_LIMIT_CEILING
    return max(100, min(int(value), ROW_LIMIT_CEILING))


MAX_ROWS = max_rows_from_env()
# Room in a request for the multipart framing and the JSON settings fields.
REQUEST_OVERHEAD_BYTES = 1024 * 1024
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + REQUEST_OVERHEAD_BYTES
DEFAULT_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
SAMPLE_DIR = Path(__file__).resolve().parents[1] / "data" / "sample"
SampleName = Literal["bfi", "course_feedback"]
SAMPLE_SCRIPTS = {"bfi": "download_data.py", "course_feedback": "download_course_feedback.py"}

# Keep uploads in memory (BLUEPRINT §2 rule 7: no uploaded data is stored).
MultiPartParser.spool_max_size = MAX_REQUEST_BYTES

TOO_LARGE_MESSAGE = (
    "The file is larger than 10 MB. Remove columns you do not need (for example free-text "
    "answers) or split the responses into smaller files, and upload again."
)

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    status: {"model": m.ErrorResponse} for status in (400, 413, 422, 500)
}

_RULES = TypeAdapter(dict[str, dict[str, bool | float]])
_ANALYSIS = TypeAdapter(m.AnalysisModel)


# --- Middleware -----------------------------------------------------------------------------


class RequestSizeLimit:
    """Refuse request bodies over ``max_bytes`` with 413, before they are read into memory.

    The Content-Length header is checked first; bodies sent without one are counted as
    they arrive.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        length = dict(scope["headers"]).get(b"content-length")
        if length is not None and length.isdigit() and int(length) > self.max_bytes:
            await error_response("file_too_large", TOO_LARGE_MESSAGE)(scope, receive, send)
            return
        received = 0

        async def counted() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > self.max_bytes:
                raise HTTPException(status_code=413, detail=TOO_LARGE_MESSAGE)
            return message

        await self.app(scope, counted, send)


class CatchUnexpected:
    """Answer unexpected errors with a plain 500 and log them without their message.

    Starlette's own handler for unexpected errors re-raises them after responding, so the
    server would print the full error, which can quote uploaded answers.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def tracked(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, tracked)
        except Exception as exc:  # noqa: BLE001 - every unexpected error ends here
            log_unexpected(exc, scope.get("method", ""), scope.get("path", ""))
            if not started:
                response = error_response("internal_error", INTERNAL_ERROR_MESSAGE)
                await response(scope, receive, send)


class SecurityHeaders:
    """Headers that every response carries.

    ``Cache-Control: no-store`` keeps results (which describe the uploaded answers) out of
    browser and proxy caches; the others stop the API's responses being sniffed as another
    type, framed, or sending the page address on to other sites.
    """

    HEADERS = (
        (b"x-content-type-options", b"nosniff"),
        (b"x-frame-options", b"DENY"),
        (b"referrer-policy", b"no-referrer"),
        (b"cache-control", b"no-store"),
    )

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                names = {name.lower() for name, _ in message.get("headers", [])}
                extra = [(n, v) for n, v in self.HEADERS if n not in names]
                message["headers"] = list(message.get("headers", [])) + extra
            await send(message)

        await self.app(scope, receive, with_headers)


RATE_LIMIT_MESSAGE = (
    "Too many analyses from this connection in the last minute. Wait a minute and try again."
)


class RateLimit:
    """At most ``per_minute`` POST requests (the analyses) per client in any 60 seconds.

    The server has one small worker; without a limit, one script could keep it busy for
    everyone. The limit is generous (60 by default) because a whole class on one college
    network can share one public address.

    Which address is the client's: if ``client_header`` is set (CLIENT_IP_HEADER, e.g.
    ``cf-connecting-ip``) and the request has it, its value; otherwise the last address in
    X-Forwarded-For, the one the nearest proxy added (earlier entries can be set by the
    client); otherwise the connection's address. The counts live in memory only and hold no
    request data.
    """

    WINDOW_SECONDS = 60.0

    def __init__(self, app: ASGIApp, per_minute: int, client_header: str | None = None) -> None:
        self.app = app
        self.per_minute = per_minute
        self.client_header = client_header.lower().encode("latin-1") if client_header else None
        self.hits: dict[str, deque[float]] = defaultdict(deque)
        self.last_sweep = time.monotonic()

    def _client(self, scope: Scope) -> str:
        headers = dict(scope["headers"])
        if self.client_header and headers.get(self.client_header):
            return headers[self.client_header].decode("latin-1").strip()
        forwarded = headers.get(b"x-forwarded-for")
        if forwarded:
            return forwarded.decode("latin-1").split(",")[-1].strip()
        client = scope.get("client")
        return client[0] if client else "unknown"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") != "POST":
            await self.app(scope, receive, send)
            return
        now = time.monotonic()
        hits = self.hits[self._client(scope)]
        while hits and now - hits[0] > self.WINDOW_SECONDS:
            hits.popleft()
        if len(hits) >= self.per_minute:
            wait = max(1, math.ceil(self.WINDOW_SECONDS - (now - hits[0])))
            response = error_response("too_many_requests", RATE_LIMIT_MESSAGE)
            response.headers["Retry-After"] = str(wait)
            await response(scope, receive, send)
            return
        hits.append(now)
        self._forget_quiet_clients(now)
        await self.app(scope, receive, send)

    def _forget_quiet_clients(self, now: float) -> None:
        """Once a window, drop the addresses not seen for a whole window. Memory stays small,
        and no address is kept for more than two windows (the privacy page says so)."""
        if now - self.last_sweep < self.WINDOW_SECONDS:
            return
        self.last_sweep = now
        for key in [k for k, v in self.hits.items() if not v or now - v[-1] > self.WINDOW_SECONDS]:
            del self.hits[key]


DEFAULT_RATE_LIMIT = 60


def rate_limit_from_env() -> int | None:
    """RATE_LIMIT_PER_MINUTE (default 60; 0 switches the limit off)."""
    value = os.environ.get("RATE_LIMIT_PER_MINUTE", str(DEFAULT_RATE_LIMIT)).strip()
    limit = int(value) if value.isdigit() else DEFAULT_RATE_LIMIT
    return limit or None


def client_header_from_env() -> str | None:
    """CLIENT_IP_HEADER: a header set by the hosting proxy that holds the visitor's address
    (unset: use X-Forwarded-For)."""
    return os.environ.get("CLIENT_IP_HEADER", "").strip() or None


# --- Request parsing ------------------------------------------------------------------------


def read_csv(file: UploadFile) -> pd.DataFrame:
    """Read the uploaded survey within the limits: a CSV file, or an Excel workbook (.xlsx,
    first worksheet). Older .xls workbooks and other binary files are refused."""
    raw = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise ApiError("file_too_large", TOO_LARGE_MESSAGE)
    if raw.startswith(XLSX_MAGIC):
        try:
            return load_xlsx(raw, max_rows=MAX_ROWS)
        except DataError as exc:
            code = "too_many_rows" if "the limit is" in str(exc) else "invalid_csv"
            raise ApiError(code, str(exc)) from exc
    if raw.startswith(XLS_MAGIC):
        raise ApiError(
            "not_csv",
            "This is an older Excel file (.xls). In Excel choose File > Save As > 'Excel "
            "Workbook (.xlsx)' or 'CSV UTF-8', and upload that file.",
        )
    if b"\x00" in raw:
        raise ApiError(
            "not_csv",
            "This is not a plain-text CSV file. Save the responses as 'CSV UTF-8' and upload "
            "that file.",
        )
    try:
        df = load_csv(raw)
    except DataError as exc:
        raise ApiError("invalid_csv", str(exc)) from exc
    if len(df) > MAX_ROWS:
        raise ApiError("too_many_rows", too_many_rows_message(len(df), MAX_ROWS))
    return df


def _json(value: str, field: str) -> Any:
    try:
        return json.loads(value)
    except json.JSONDecodeError as exc:
        name = FIELD_NAMES.get(field, field)
        raise ApiError(
            "invalid_json",
            f"{name[0].upper()}{name[1:]} is not valid JSON (line {exc.lineno}, column "
            f"{exc.colno}): {exc.msg}.",
        ) from exc


def parse_schema(value: str) -> SurveySchema:
    data = _json(value, "schema")
    try:
        model = m.SurveySchemaModel.model_validate(data, strict=False)
    except ValidationError as exc:
        raise ApiError("invalid_schema", validation_message(exc, "The schema fields")) from exc
    unknown = sorted(set(data) - set(m.SurveySchemaModel.model_fields))
    if unknown:
        raise ApiError("invalid_schema", f"Unknown schema fields: {', '.join(unknown)}.")
    try:
        return SurveySchema.from_dict(model.model_dump())
    except SchemaError as exc:
        raise ApiError("invalid_schema", str(exc)) from exc


def parse_rules(value: str | None) -> dict[str, dict[str, Any]] | None:
    if value is None:
        return None
    try:
        rules = _RULES.validate_python(_json(value, "rules"))
        merge_rules(rules)
    except ValidationError as exc:
        message = validation_message(exc, "The flag-rule settings")
        raise ApiError("invalid_settings", message) from exc
    except ValueError as exc:
        raise ApiError("invalid_settings", str(exc)) from exc
    return rules


def _validated(adapter: TypeAdapter | type[BaseModel], value: str, field: str, what: str) -> Any:
    data = _json(value, field)
    try:
        if isinstance(adapter, TypeAdapter):
            return adapter.validate_python(data)
        return adapter.model_validate(data)
    except ValidationError as exc:
        raise ApiError("invalid_settings", validation_message(exc, what)) from exc


def parse_analysis(value: str | None):
    if value is None:
        return None
    model = _validated(_ANALYSIS, value, "analysis", "The analysis settings")
    return convert.to_analysis(model)


def parse_fsqca(value: str | None):
    if value is None:
        return None
    model = _validated(m.FsqcaSpecModel, value, "fsqca", "The fsQCA settings")
    return convert.to_fsqca_spec(model)


def analysis_concurrency() -> int:
    """ANALYSIS_CONCURRENCY: analyses allowed to run at the same time (default 1).

    A 50,000-row analysis peaks at about 468 MB in this process (scripts/stress_test.py,
    measured on Linux 7 December 2026), and Render's service has 512 MB, so two at once could
    run out of memory and stop the server for everyone. Further requests wait their turn; an
    analysis takes seconds.
    """
    value = os.environ.get("ANALYSIS_CONCURRENCY", "1").strip()
    return max(1, int(value)) if value.isdigit() else 1


_ANALYSIS_SLOTS = threading.BoundedSemaphore(analysis_concurrency())


def analyse(df: pd.DataFrame, schema: SurveySchema, **settings: Any) -> Results:
    """Run the pipeline, one analysis at a time (see :func:`analysis_concurrency`); data
    that does not fit the schema is a 400, bad settings a 422."""
    try:
        with _ANALYSIS_SLOTS:
            return run_pipeline(df, schema, **settings)
    except DataError as exc:
        raise ApiError("data_mismatch", str(exc)) from exc
    except ValueError as exc:
        raise ApiError("invalid_settings", str(exc)) from exc


def download_name(upload_name: str | None, prefix: str, extension: str) -> str:
    """A safe download file name based on the uploaded file's name."""
    stem = re.sub(r"[^A-Za-z0-9_-]+", "_", Path(upload_name or "").stem).strip("_")[:60]
    return f"{prefix}_{stem or 'survey'}.{extension}"


# A spreadsheet treats a cell that starts with one of these as a formula. Text cells in a
# CSV download that start with one get a leading apostrophe, so that opening the file in
# Excel or Google Sheets cannot run a formula hidden in an uploaded value (OWASP "CSV
# injection"). Numbers are left alone: -0.5 is a number, not a formula.
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def spreadsheet_safe(table: pd.DataFrame) -> pd.DataFrame:
    """A copy of ``table`` in which text cells cannot be read as spreadsheet formulas."""
    safe = table.copy()
    for column in safe.columns:
        if not pd.api.types.is_numeric_dtype(safe[column]):
            safe[column] = safe[column].map(
                lambda v: f"'{v}" if isinstance(v, str) and v.startswith(FORMULA_STARTS) else v
            )
    return safe


def _attachment(name: str) -> dict[str, str]:
    return {"Content-Disposition": f'attachment; filename="{name}"'}


# --- Form fields ----------------------------------------------------------------------------

FileField = Annotated[
    UploadFile,
    File(description="The survey responses as a CSV file or an Excel workbook (.xlsx)."),
]
SchemaField = Annotated[
    str,
    Form(
        alias="schema",
        description="The survey schema as JSON text (see the SurveySchemaModel shape).",
    ),
]
RulesField = Annotated[
    str | None,
    Form(
        description=(
            'Optional flag-rule overrides as JSON text, e.g. {"even_odd": {"r_below": 0.2}} or '
            '{"psychsyn": {"enabled": false}}.'
        )
    ),
]
NFactorsField = Annotated[
    int | None,
    Form(description="Optional number of EFA factors; leave out to let parallel analysis decide."),
]
FsqcaField = Annotated[
    str | None,
    Form(description="Optional fsQCA settings as JSON text (see the FsqcaSpecModel shape)."),
]
AnalysisField = Annotated[
    str,
    Form(
        description=(
            "The analysis to check, as JSON text: "
            '{"type": "group_comparison", "scale": ..., "group_column": ..., "group_a": ..., '
            '"group_b": ...} or {"type": "correlation", "scale_x": ..., "scale_y": ...}.'
        )
    ),
]
OptionalAnalysisField = Annotated[
    str | None, Form(description="Optional analysis to check for robustness, as JSON text.")
]


# --- App ------------------------------------------------------------------------------------


def allowed_origins() -> list[str]:
    """Origins allowed by CORS: the comma-separated ALLOWED_ORIGINS variable, or the local
    development addresses of the website."""
    value = os.environ.get("ALLOWED_ORIGINS", "")
    origins = [o.strip().rstrip("/") for o in value.split(",") if o.strip()]
    return origins or list(DEFAULT_ORIGINS)


def create_app(
    origins: list[str] | None = None,
    rate_limit_per_minute: int | None = None,
    client_header: str | None = None,
) -> FastAPI:
    """The API. ``rate_limit_per_minute`` caps POST requests per client (None: no cap; the
    deployed app uses :func:`rate_limit_from_env`), with the client found as described in
    :class:`RateLimit`."""
    app = FastAPI(
        title="SurveyDoctor API",
        version=__version__,
        description=(
            "Quality checks for rating-scale survey data. Stateless: every request carries its "
            "CSV, which is processed in memory and discarded. No uploaded data is stored."
        ),
    )
    app.add_exception_handler(ApiError, api_error_handler)
    app.add_exception_handler(RequestValidationError, request_validation_handler)
    app.add_exception_handler(StarletteHTTPException, http_error_handler)
    # Added innermost first: CORS is outermost, so error responses carry CORS headers too.
    app.add_middleware(CatchUnexpected)
    app.add_middleware(RequestSizeLimit, max_bytes=MAX_REQUEST_BYTES)
    if rate_limit_per_minute:
        app.add_middleware(RateLimit, per_minute=rate_limit_per_minute, client_header=client_header)
    app.add_middleware(SecurityHeaders)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins if origins is not None else allowed_origins(),
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )

    @app.get("/api/health", response_model=m.HealthResponse)
    def health() -> m.HealthResponse:
        """Used by the website to check that the server is awake."""
        return m.HealthResponse(
            status="ok", version=__version__, max_rows=MAX_ROWS, max_upload_bytes=MAX_UPLOAD_BYTES
        )

    @app.get("/api/sample", response_model=m.SampleResponse, responses=ERROR_RESPONSES)
    def sample(name: SampleName = "bfi") -> m.SampleResponse:
        """A sample dataset as CSV text, with its schema: 'bfi' (personality, 2,800
        respondents) or 'course_feedback' (5,820 course evaluations, UCI, CC BY 4.0)."""
        csv_path, schema_path = SAMPLE_DIR / f"{name}.csv", SAMPLE_DIR / f"{name}_schema.json"
        if not (csv_path.exists() and schema_path.exists()):
            script = SAMPLE_SCRIPTS[name]
            raise ApiError(
                "sample_missing",
                f"The sample data is not on the server. Run 'python scripts/{script}' in the "
                "backend folder.",
            )
        return m.SampleResponse(
            filename=csv_path.name,
            csv=csv_path.read_text(encoding="utf-8"),
            schema=convert.schema_model(SurveySchema.load(schema_path)),
        )

    @app.post("/api/inspect", response_model=m.InspectResponse, responses=ERROR_RESPONSES)
    def inspect(file: FileField) -> m.InspectResponse:
        """Columns, a 10-row preview without personal columns, short codes and the
        proposed answer-label mapping."""
        return convert.inspect_response(read_csv(file), file.filename)

    @app.post("/api/analyze", response_model=m.AnalyzeResponse, responses=ERROR_RESPONSES)
    def analyze(
        file: FileField,
        schema_text: SchemaField,
        rules: RulesField = None,
        n_factors: NFactorsField = None,
        fsqca: FsqcaField = None,
    ) -> m.AnalyzeResponse:
        """Every check on the survey: flags, reliability, structure, sample sensitivity and,
        if requested, the fsQCA."""
        survey_schema, rule_settings = parse_schema(schema_text), parse_rules(rules)
        spec = parse_fsqca(fsqca)
        results = analyse(
            read_csv(file), survey_schema, rules=rule_settings, n_factors=n_factors, fsqca_spec=spec
        )
        return convert.analyze_response(results)

    @app.post("/api/robustness", response_model=m.RobustnessResponse, responses=ERROR_RESPONSES)
    def robustness(
        file: FileField,
        schema_text: SchemaField,
        analysis: AnalysisField,
        rules: RulesField = None,
        n_factors: NFactorsField = None,
    ) -> m.RobustnessResponse:
        """The declared analysis on all respondents and without each flag variant, the
        verdict, and the verdict band updated with it. Send the same rules and n_factors as
        to /api/analyze so the verdict band matches."""
        survey_schema, rule_settings = parse_schema(schema_text), parse_rules(rules)
        spec = parse_analysis(analysis)
        results = analyse(
            read_csv(file), survey_schema, rules=rule_settings, n_factors=n_factors, analysis=spec
        )
        return convert.robustness_response(results)

    @app.post(
        "/api/report",
        response_class=HTMLResponse,
        responses={**ERROR_RESPONSES, 200: {"content": {"text/html": {}}}},
    )
    def report(
        file: FileField,
        schema_text: SchemaField,
        rules: RulesField = None,
        n_factors: NFactorsField = None,
        analysis: OptionalAnalysisField = None,
        fsqca: FsqcaField = None,
    ) -> HTMLResponse:
        """The self-contained HTML report, as a file download."""
        survey_schema, rule_settings = parse_schema(schema_text), parse_rules(rules)
        spec, fsqca_spec = parse_analysis(analysis), parse_fsqca(fsqca)
        df = read_csv(file)
        results = analyse(
            df, survey_schema, rules=rule_settings, n_factors=n_factors, analysis=spec,
            fsqca_spec=fsqca_spec,
        )  # fmt: skip
        html = build_report(results, source_name=file.filename)
        name = download_name(file.filename, "surveydoctor_report", "html")
        return HTMLResponse(html, headers=_attachment(name))

    @app.post(
        "/api/export/flags",
        response_class=Response,
        responses={**ERROR_RESPONSES, 200: {"content": {"text/csv": {}}}},
    )
    def export_flags(
        file: FileField, schema_text: SchemaField, rules: RulesField = None
    ) -> Response:
        """Respondent-level indices, flags and reasons as CSV. Personal columns are never
        included."""
        survey_schema, rule_settings = parse_schema(schema_text), parse_rules(rules)
        results = analyse(read_csv(file), survey_schema, rules=rule_settings)
        table = spreadsheet_safe(respondent_table(results))
        body = table.to_csv(index=False, lineterminator="\n")
        name = download_name(file.filename, "surveydoctor_flags", "csv")
        return Response(
            body.encode("utf-8-sig"), media_type="text/csv; charset=utf-8",
            headers=_attachment(name),
        )  # fmt: skip

    return app


app = create_app(
    rate_limit_per_minute=rate_limit_from_env(), client_header=client_header_from_env()
)
