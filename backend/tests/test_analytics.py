from __future__ import annotations

import json
import numpy as np
import pandas as pd

from app.analytics import (
    compute_correlation,
    compute_distribution,
    compute_health,
    compute_outliers_preview,
    compute_preview,
)


def test_json_safety_with_nan_and_inf() -> None:
    df = pd.DataFrame(
        {
            "a": [1.0, 2.0, np.nan, np.inf, -np.inf, 6.0],
            "b": [2.0, 4.0, 6.0, 8.0, 10.0, 12.0],
            "cat": ["x", "x", "y", None, "z", "x"],
        }
    )
    health = compute_health(df)
    preview = compute_preview(df)
    corr = compute_correlation(df, method="pearson")
    dist_num = compute_distribution(df, "a")
    dist_cat = compute_distribution(df, "cat")
    outliers = compute_outliers_preview(df, "a")

    payload = {
        "health": health.model_dump(),
        "preview": preview,
        "corr": corr,
        "dist_num": dist_num,
        "dist_cat": dist_cat,
        "outliers": outliers,
    }
    serialized = json.dumps(payload, allow_nan=False)
    assert len(serialized) > 0


def test_correlation_top_pairs_sorted() -> None:
    df = pd.DataFrame(
        {
            "x": [1, 2, 3, 4, 5, 6],
            "y": [2, 4, 6, 8, 10, 12],
            "z": [10, 3, 8, 2, 9, 1],
        }
    )
    res = compute_correlation(df, method="pearson")
    assert res["columns"] == ["x", "y", "z"]
    assert res["top_pairs"][0]["col_a"] == "x"
    assert res["top_pairs"][0]["col_b"] == "y"
    assert abs(res["top_pairs"][0]["value"] - 1.0) < 1e-6


def test_categorical_distribution_counts() -> None:
    df = pd.DataFrame({"label": ["A", "A", "A", "B", "C", None]})
    res = compute_distribution(df, "label")
    assert res["kind"] == "categorical"
    assert res["unique_count"] == 3
    assert res["categories"][0] == {"label": "A", "count": 3, "pct": 60.0}
