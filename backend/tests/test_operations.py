from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.models import OperationStep
from app.operations import apply_operation, generate_full_script


def _sample_df() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "city": [" Istanbul ", "istanbul", "Ankara", "Ankara", None, " Istanbul "],
            "num_str": ["10", "20", "30", "30", "bad", "10"],
            "val": [10.0, 20.0, 30.0, 30.0, np.nan, 10.0],
            "price": [100.0, 120.0, 110.0, 110.0, 9000.0, 100.0],
            "const_col": ["TR", "TR", "TR", "TR", "TR", "TR"],
        }
    )


def test_drop_duplicates_and_constant_columns() -> None:
    df = _sample_df()
    df1, summary1 = apply_operation(df, OperationStep(op="drop_duplicates", keep="first"))
    assert len(df1) == 4
    assert "2 duplicate" in summary1

    df2, summary2 = apply_operation(df1, OperationStep(op="drop_constant_columns"))
    assert "const_col" not in df2.columns
    assert "1 sabit sütun" in summary2


def test_missing_value_operations() -> None:
    df = _sample_df()
    df_filled, _ = apply_operation(
        df, OperationStep(op="fill_missing", column="val", strategy="median")
    )
    assert df_filled["val"].isna().sum() == 0

    df_dropped, _ = apply_operation(
        df, OperationStep(op="drop_missing_rows", columns=["city"])
    )
    assert df_dropped["city"].isna().sum() == 0
    assert len(df_dropped) == len(df) - 1


def test_outliers_clip_and_drop() -> None:
    df = pd.DataFrame({"x": [10.0, 12.0, 11.0, 13.0, 12.5, 500.0]})
    clipped, _ = apply_operation(
        df,
        OperationStep(op="handle_outliers", column="x", method="iqr", threshold=1.5, action="clip"),
    )
    assert clipped["x"].max() < 500.0

    dropped, _ = apply_operation(
        df,
        OperationStep(op="handle_outliers", column="x", method="iqr", threshold=1.5, action="drop"),
    )
    assert len(dropped) == 5


def test_clean_text_and_cast_type_and_drop_columns() -> None:
    df = _sample_df()
    df1, _ = apply_operation(
        df, OperationStep(op="clean_text", column="city", strip=True, case="title")
    )
    assert df1.loc[0, "city"] == "Istanbul"
    assert pd.isna(df1.loc[4, "city"])

    df2, _ = apply_operation(
        df1, OperationStep(op="cast_type", column="num_str", target_type="numeric")
    )
    assert pd.api.types.is_numeric_dtype(df2["num_str"])
    assert pd.isna(df2.loc[4, "num_str"])

    df3, _ = apply_operation(df2, OperationStep(op="drop_columns", columns=["const_col"]))
    assert "const_col" not in df3.columns


def test_invalid_column_raises() -> None:
    df = _sample_df()
    with pytest.raises(ValueError):
        apply_operation(df, OperationStep(op="fill_missing", column="missing_col", strategy="mean"))


def test_generated_script_exec_matches_apply_operation() -> None:
    orig = _sample_df()
    steps = [
        OperationStep(op="drop_duplicates", keep="first"),
        OperationStep(op="drop_constant_columns"),
        OperationStep(op="clean_text", column="city", strip=True, case="title"),
        OperationStep(op="cast_type", column="num_str", target_type="numeric"),
        OperationStep(op="fill_missing", column="val", strategy="median"),
        OperationStep(op="handle_outliers", column="price", method="iqr", threshold=1.5, action="clip"),
        OperationStep(op="drop_missing_rows", columns=["city"]),
    ]

    expected_df = orig.copy()
    for step in steps:
        expected_df, _ = apply_operation(expected_df, step)

    script = generate_full_script("sample.csv", steps)
    # Replace read_csv / to_csv lines for in-memory exec verification
    lines = [
        line
        for line in script.splitlines()
        if not line.startswith("df = pd.read_") and not line.startswith("df.to_csv(")
    ]
    exec_code = "\n".join(lines)
    ns: dict = {"df": orig.copy(), "pd": pd}
    exec(exec_code, ns)
    actual_df = ns["df"]

    assert actual_df.shape == expected_df.shape
    assert list(actual_df.columns) == list(expected_df.columns)
    pd.testing.assert_frame_equal(actual_df.reset_index(drop=True), expected_df.reset_index(drop=True))
