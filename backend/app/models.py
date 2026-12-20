from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class OperationStep(BaseModel):
    op: Literal[
        "drop_duplicates",
        "drop_missing_rows",
        "fill_missing",
        "drop_columns",
        "drop_constant_columns",
        "handle_outliers",
        "clean_text",
        "cast_type",
    ]
    # drop_duplicates
    subset: list[str] | None = None
    keep: Literal["first", "last", "none"] = "first"
    # drop_missing_rows / drop_columns
    columns: list[str] | None = None
    # fill_missing / handle_outliers / clean_text / cast_type
    column: str | None = None
    strategy: Literal["mean", "median", "mode", "constant"] | None = None
    value: Any = None
    # handle_outliers
    method: Literal["iqr", "zscore"] = "iqr"
    threshold: float = 1.5
    action: Literal["clip", "drop"] = "clip"
    # clean_text
    strip: bool = True
    case: Literal["none", "lower", "upper", "title"] = "none"
    # cast_type
    target_type: Literal["numeric", "string", "datetime"] | None = None


class StepRecord(BaseModel):
    index: int
    step: OperationStep
    summary: str
    code: str


class HealthSummary(BaseModel):
    rows: int
    cols: int
    missing_cells: int
    missing_pct: float
    duplicate_rows: int
    memory_mb: float
    constant_columns: list[str]
    delta_rows: int = 0
    delta_missing_pct: float = 0.0
    delta_duplicates: int = 0


class ColumnInfo(BaseModel):
    name: str
    dtype: str
    kind: Literal["numeric", "categorical", "datetime", "boolean"]
    missing_count: int
    missing_pct: float
    unique_count: int
    is_constant: bool


class SessionState(BaseModel):
    session_id: str
    filename: str
    health: HealthSummary
    initial_health: HealthSummary
    columns: list[ColumnInfo]
    history: list[StepRecord]
    full_code: str


class BatchFileInfo(BaseModel):
    file_id: str
    filename: str
    size_bytes: int
    sha256: str
    rows: int
    cols: int
    missing_pct: float
    duplicate_rows: int
    is_duplicate_file: bool
    duplicate_of: str | None = None
    columns: list[str]


class BatchHealth(BaseModel):
    total_files: int
    duplicate_files: int
    unique_files: int
    total_rows: int
    total_size_kb: float
    schemas_match: bool
    delta_files: int = 0
    delta_duplicate_files: int = 0


class BatchState(BaseModel):
    batch_id: str
    files: list[BatchFileInfo]
    health: BatchHealth
    initial_health: BatchHealth
    active_file_id: str | None = None
    active_mode: Literal["single_file", "merged"] = "single_file"
    active_session: SessionState | None = None
