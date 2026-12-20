from __future__ import annotations

import math
from typing import Any
import numpy as np
import pandas as pd

from .models import ColumnInfo, HealthSummary
from .operations import _compute_bounds

SAMPLE_LIMIT = 100_000
BOXPLOT_SAMPLE_LIMIT = 5_000


def _to_json_safe(val: Any) -> Any:
    """Convert pandas/numpy values into JSON-safe Python primitives (NaN/Inf -> None)."""
    if val is None:
        return None
    if isinstance(val, (pd.Timestamp, np.datetime64)):
        if pd.isna(val):
            return None
        return str(pd.Timestamp(val).isoformat())
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    if isinstance(val, (np.integer, int)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, 6)
    try:
        if pd.isna(val):
            return None
    except (TypeError, ValueError):
        pass
    return str(val) if not isinstance(val, (str, list, dict)) else val


def _maybe_sample(df: pd.DataFrame, limit: int = SAMPLE_LIMIT) -> tuple[pd.DataFrame, bool, int]:
    if len(df) > limit:
        sampled_df = df.sample(n=limit, random_state=42)
        return sampled_df, True, limit
    return df, False, len(df)


def _column_kind(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    return "categorical"


def compute_health(
    df: pd.DataFrame, initial_health: HealthSummary | None = None
) -> HealthSummary:
    rows = int(len(df))
    cols = int(len(df.columns))
    total_cells = rows * cols
    missing_cells = int(df.isna().sum().sum()) if total_cells > 0 else 0
    missing_pct = round((missing_cells / total_cells) * 100, 2) if total_cells > 0 else 0.0
    duplicate_rows = int(df.duplicated().sum()) if rows > 0 else 0
    memory_mb = round(float(df.memory_usage(deep=True).sum()) / (1024 * 1024), 2)
    constant_columns = [str(c) for c in df.columns if df[c].nunique(dropna=False) <= 1]

    delta_rows = 0
    delta_missing_pct = 0.0
    delta_duplicates = 0
    if initial_health is not None:
        delta_rows = rows - initial_health.rows
        delta_missing_pct = round(missing_pct - initial_health.missing_pct, 2)
        delta_duplicates = duplicate_rows - initial_health.duplicate_rows

    return HealthSummary(
        rows=rows,
        cols=cols,
        missing_cells=missing_cells,
        missing_pct=missing_pct,
        duplicate_rows=duplicate_rows,
        memory_mb=memory_mb,
        constant_columns=constant_columns,
        delta_rows=delta_rows,
        delta_missing_pct=delta_missing_pct,
        delta_duplicates=delta_duplicates,
    )


def compute_columns(df: pd.DataFrame) -> list[ColumnInfo]:
    rows = len(df)
    result: list[ColumnInfo] = []
    for col in df.columns:
        s = df[col]
        missing_count = int(s.isna().sum())
        missing_pct = round((missing_count / rows) * 100, 2) if rows > 0 else 0.0
        unique_count = int(s.nunique(dropna=True))
        is_constant = s.nunique(dropna=False) <= 1
        result.append(
            ColumnInfo(
                name=str(col),
                dtype=str(s.dtype),
                kind=_column_kind(s),  # type: ignore[arg-type]
                missing_count=missing_count,
                missing_pct=missing_pct,
                unique_count=unique_count,
                is_constant=bool(is_constant),
            )
        )
    return result


def compute_preview(df: pd.DataFrame, page: int = 1, page_size: int = 50) -> dict[str, Any]:
    page = max(1, page)
    page_size = max(1, min(page_size, 200))
    total_rows = int(len(df))
    start = (page - 1) * page_size
    end = start + page_size
    chunk = df.iloc[start:end]

    rows_data: list[dict[str, Any]] = []
    for _, row in chunk.iterrows():
        rows_data.append({str(col): _to_json_safe(row[col]) for col in df.columns})

    return {
        "columns": [str(c) for c in df.columns],
        "rows": rows_data,
        "total_rows": total_rows,
        "page": page,
        "page_size": page_size,
    }


def compute_correlation(df: pd.DataFrame, method: str = "pearson") -> dict[str, Any]:
    if method not in ("pearson", "spearman"):
        raise ValueError(f"Desteklenmeyen korelasyon yöntemi: {method!r}")

    work_df, sampled, sample_size = _maybe_sample(df)
    num_cols = [
        str(c)
        for c in work_df.columns
        if pd.api.types.is_numeric_dtype(work_df[c]) and not pd.api.types.is_bool_dtype(work_df[c])
    ]
    if len(num_cols) < 2:
        return {
            "columns": num_cols,
            "matrix": [],
            "top_pairs": [],
            "sampled": sampled,
            "sample_size": sample_size,
        }

    corr_df = work_df[num_cols].corr(method=method)
    matrix = [
        [_to_json_safe(corr_df.iloc[i, j]) for j in range(len(num_cols))]
        for i in range(len(num_cols))
    ]

    pairs: list[dict[str, Any]] = []
    for i in range(len(num_cols)):
        for j in range(i + 1, len(num_cols)):
            val = _to_json_safe(corr_df.iloc[i, j])
            if val is not None:
                pairs.append(
                    {
                        "col_a": num_cols[i],
                        "col_b": num_cols[j],
                        "value": round(float(val), 4),
                    }
                )
    pairs.sort(key=lambda x: abs(x["value"]), reverse=True)

    return {
        "columns": num_cols,
        "matrix": matrix,
        "top_pairs": pairs[:15],
        "sampled": sampled,
        "sample_size": sample_size,
    }


def compute_distribution(
    df: pd.DataFrame, column: str, bins: int = 30
) -> dict[str, Any]:
    if column not in df.columns:
        raise ValueError(f"Sütun bulunamadı: {column!r}")

    work_df, sampled, sample_size = _maybe_sample(df)
    s = work_df[column]
    kind = _column_kind(s)

    if kind == "numeric":
        clean = s.dropna().astype(float)
        # Filter out Inf values for histogram/stats safety
        finite = clean[np.isfinite(clean)]
        if finite.empty:
            return {
                "column": column,
                "kind": "numeric",
                "sampled": sampled,
                "sample_size": sample_size,
                "histogram": {"counts": [], "edges": []},
                "boxplot_values": [],
                "stats": None,
                "iqr_outliers": 0,
                "zscore_outliers": 0,
            }

        counts, edges = np.histogram(finite.to_numpy(), bins=min(bins, max(5, len(finite.unique()))))
        box_series = finite.sample(n=BOXPLOT_SAMPLE_LIMIT, random_state=42) if len(finite) > BOXPLOT_SAMPLE_LIMIT else finite

        q1 = float(finite.quantile(0.25))
        q3 = float(finite.quantile(0.75))
        iqr = q3 - q1
        iqr_low, iqr_high = q1 - 1.5 * iqr, q3 + 1.5 * iqr
        iqr_outliers = int(((finite < iqr_low) | (finite > iqr_high)).sum())

        mean = float(finite.mean())
        std = float(finite.std())
        if std > 0 and not np.isnan(std):
            z_outliers = int(((finite < mean - 3.0 * std) | (finite > mean + 3.0 * std)).sum())
        else:
            z_outliers = 0

        stats = {
            "mean": _to_json_safe(mean),
            "median": _to_json_safe(finite.median()),
            "std": _to_json_safe(std),
            "min": _to_json_safe(finite.min()),
            "max": _to_json_safe(finite.max()),
            "q1": _to_json_safe(q1),
            "q3": _to_json_safe(q3),
        }

        return {
            "column": column,
            "kind": "numeric",
            "sampled": sampled,
            "sample_size": sample_size,
            "histogram": {
                "counts": [int(c) for c in counts.tolist()],
                "edges": [_to_json_safe(e) for e in edges.tolist()],
            },
            "boxplot_values": [_to_json_safe(v) for v in box_series.tolist()],
            "stats": stats,
            "iqr_outliers": iqr_outliers,
            "zscore_outliers": z_outliers,
        }

    # Categorical / boolean / datetime
    non_null = s.dropna().astype(str)
    total_non_null = int(len(non_null))
    vc = non_null.value_counts()
    top = vc.head(20)
    other_count = int(vc.iloc[20:].sum()) if len(vc) > 20 else 0
    categories = [
        {
            "label": str(label),
            "count": int(cnt),
            "pct": round((int(cnt) / total_non_null) * 100, 2) if total_non_null > 0 else 0.0,
        }
        for label, cnt in top.items()
    ]
    return {
        "column": column,
        "kind": kind,
        "sampled": sampled,
        "sample_size": sample_size,
        "categories": categories,
        "other_count": other_count,
        "unique_count": int(vc.shape[0]),
    }


def compute_outliers_preview(
    df: pd.DataFrame, column: str, method: str = "iqr", threshold: float = 1.5
) -> dict[str, Any]:
    if column not in df.columns:
        raise ValueError(f"Sütun bulunamadı: {column!r}")
    if not pd.api.types.is_numeric_dtype(df[column]):
        raise ValueError(f"'{column}' sayısal bir sütun değil.")

    s = df[column].dropna().astype(float)
    finite = s[np.isfinite(s)]
    if finite.empty:
        return {
            "column": column,
            "method": method,
            "threshold": threshold,
            "outlier_count": 0,
            "outlier_pct": 0.0,
            "lower_bound": None,
            "upper_bound": None,
            "boxplot_values": [],
        }

    lower, upper = _compute_bounds(finite, method, threshold)
    mask = (finite < lower) | (finite > upper)
    outlier_count = int(mask.sum())
    outlier_pct = round((outlier_count / len(finite)) * 100, 2)
    box_series = finite.sample(n=BOXPLOT_SAMPLE_LIMIT, random_state=42) if len(finite) > BOXPLOT_SAMPLE_LIMIT else finite

    return {
        "column": column,
        "method": method,
        "threshold": threshold,
        "outlier_count": outlier_count,
        "outlier_pct": outlier_pct,
        "lower_bound": _to_json_safe(lower),
        "upper_bound": _to_json_safe(upper),
        "boxplot_values": [_to_json_safe(v) for v in box_series.tolist()],
    }
