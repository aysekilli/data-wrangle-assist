from __future__ import annotations

from pathlib import Path
from typing import Any
import numpy as np
import pandas as pd

from .models import OperationStep


def _require_column(df: pd.DataFrame, col: str | None) -> str:
    if not col or col not in df.columns:
        raise ValueError(f"Sütun bulunamadı: {col!r}")
    return col


def _require_numeric(df: pd.DataFrame, col: str) -> None:
    if not pd.api.types.is_numeric_dtype(df[col]):
        raise ValueError(f"'{col}' sayısal bir sütun değil (tip: {df[col].dtype}).")


def _coerce_constant_value(series: pd.Series, value: Any) -> Any:
    if value is None:
        return None
    if pd.api.types.is_numeric_dtype(series) and isinstance(value, str):
        try:
            num = float(value)
            if pd.api.types.is_integer_dtype(series) and num.is_integer():
                return int(num)
            return num
        except ValueError:
            return value
    return value


def _compute_bounds(
    series: pd.Series, method: str, threshold: float
) -> tuple[float, float]:
    clean = series.dropna()
    if clean.empty:
        raise ValueError("Sütun tamamen boş olduğu için aykırı değer sınırı hesaplanamıyor.")
    if method == "iqr":
        q1 = float(clean.quantile(0.25))
        q3 = float(clean.quantile(0.75))
        iqr = q3 - q1
        return q1 - threshold * iqr, q3 + threshold * iqr
    if method == "zscore":
        mean = float(clean.mean())
        std = float(clean.std())
        if std == 0 or np.isnan(std):
            return mean, mean
        return mean - threshold * std, mean + threshold * std
    raise ValueError(f"Desteklenmeyen aykırı değer yöntemi: {method!r}")


def apply_operation(df: pd.DataFrame, step: OperationStep) -> tuple[pd.DataFrame, str]:
    """Apply a single cleaning step to a copy of df and return (new_df, summary)."""
    df = df.copy()
    op = step.op

    if op == "drop_duplicates":
        subset = step.subset if step.subset else None
        if subset:
            for col in subset:
                _require_column(df, col)
        keep_val: str | bool = False if step.keep == "none" else step.keep
        before = len(df)
        df = df.drop_duplicates(subset=subset, keep=keep_val).reset_index(drop=True)
        removed = before - len(df)
        return df, f"{removed} duplicate satır silindi"

    if op == "drop_missing_rows":
        subset = step.columns if step.columns else None
        if subset:
            for col in subset:
                _require_column(df, col)
        before = len(df)
        df = df.dropna(subset=subset).reset_index(drop=True)
        removed = before - len(df)
        return df, f"Eksik veri içeren {removed} satır silindi"

    if op == "fill_missing":
        col = _require_column(df, step.column)
        strategy = step.strategy
        if not strategy:
            raise ValueError("Doldurma stratejisi belirtilmelidir.")
        missing_before = int(df[col].isna().sum())
        if strategy in ("mean", "median"):
            _require_numeric(df, col)
            if df[col].dropna().empty:
                raise ValueError(f"'{col}' sütunu tamamen boş, {strategy} hesaplanamıyor.")
            fill_val = float(df[col].mean() if strategy == "mean" else df[col].median())
            df[col] = df[col].fillna(fill_val)
        elif strategy == "mode":
            modes = df[col].dropna().mode()
            if modes.empty:
                raise ValueError(f"'{col}' sütunu tamamen boş, mod hesaplanamıyor.")
            df[col] = df[col].fillna(modes.iloc[0])
        elif strategy == "constant":
            if step.value is None or step.value == "":
                raise ValueError("Sabit değer boş olamaz.")
            fill_val = _coerce_constant_value(df[col], step.value)
            df[col] = df[col].fillna(fill_val)
        else:
            raise ValueError(f"Bilinmeyen strateji: {strategy!r}")
        filled = missing_before - int(df[col].isna().sum())
        return df, f"'{col}' içindeki {filled} eksik değer ({strategy}) dolduruldu"

    if op == "drop_columns":
        cols = step.columns or []
        if not cols:
            raise ValueError("Silinecek en az bir sütun seçilmelidir.")
        for col in cols:
            _require_column(df, col)
        df = df.drop(columns=cols)
        return df, f"{len(cols)} sütun silindi ({', '.join(cols)})"

    if op == "drop_constant_columns":
        const_cols = [c for c in df.columns if df[c].nunique(dropna=False) <= 1]
        if not const_cols:
            return df, "Sabit sütun bulunamadı"
        df = df.drop(columns=const_cols)
        return df, f"{len(const_cols)} sabit sütun silindi ({', '.join(const_cols)})"

    if op == "handle_outliers":
        col = _require_column(df, step.column)
        _require_numeric(df, col)
        lower, upper = _compute_bounds(df[col], step.method, step.threshold)
        mask = (df[col] < lower) | (df[col] > upper)
        count = int(mask.sum())
        if step.action == "clip":
            df[col] = df[col].clip(lower=lower, upper=upper)
            return df, f"'{col}' sütununda {count} aykırı değer kırpıldı"
        if step.action == "drop":
            df = df[~mask].reset_index(drop=True)
            return df, f"'{col}' sütununda {count} aykırı satır silindi"
        raise ValueError(f"Bilinmeyen aykırı değer aksiyonu: {step.action!r}")

    if op == "clean_text":
        col = _require_column(df, step.column)
        na_mask = df[col].isna()
        s = df[col].astype("string")
        if step.strip:
            s = s.str.strip()
        if step.case == "lower":
            s = s.str.lower()
        elif step.case == "upper":
            s = s.str.upper()
        elif step.case == "title":
            s = s.str.title()
        df[col] = s.where(~na_mask, pd.NA)
        parts = []
        if step.strip:
            parts.append("boşluk kırpma")
        if step.case != "none":
            parts.append(step.case)
        desc = ", ".join(parts) if parts else "değişiklik yok"
        return df, f"'{col}' metni temizlendi ({desc})"

    if op == "cast_type":
        col = _require_column(df, step.column)
        target = step.target_type
        if target == "numeric":
            df[col] = pd.to_numeric(df[col], errors="coerce")
        elif target == "string":
            na_mask = df[col].isna()
            df[col] = df[col].astype("string").where(~na_mask, pd.NA)
        elif target == "datetime":
            df[col] = pd.to_datetime(df[col], errors="coerce")
        else:
            raise ValueError(f"Desteklenmeyen hedef tip: {target!r}")
        return df, f"'{col}' tipi '{target}' olarak dönüştürüldü"

    raise ValueError(f"Bilinmeyen işlem: {op!r}")


def generate_code_snippet(step: OperationStep) -> str:
    """Generate the exact pandas code snippet corresponding to step."""
    op = step.op

    if op == "drop_duplicates":
        keep_repr = "False" if step.keep == "none" else repr(step.keep)
        if step.subset:
            return (
                f"df = df.drop_duplicates(subset={step.subset!r}, keep={keep_repr})"
                f".reset_index(drop=True)"
            )
        return f"df = df.drop_duplicates(keep={keep_repr}).reset_index(drop=True)"

    if op == "drop_missing_rows":
        if step.columns:
            return f"df = df.dropna(subset={step.columns!r}).reset_index(drop=True)"
        return "df = df.dropna().reset_index(drop=True)"

    if op == "fill_missing":
        col = repr(step.column)
        s = step.strategy
        if s == "mean":
            return f"df[{col}] = df[{col}].fillna(df[{col}].mean())"
        if s == "median":
            return f"df[{col}] = df[{col}].fillna(df[{col}].median())"
        if s == "mode":
            return f"df[{col}] = df[{col}].fillna(df[{col}].dropna().mode().iloc[0])"
        if s == "constant":
            val = step.value
            if isinstance(val, str):
                try:
                    num = float(val)
                    val = int(num) if num.is_integer() else num
                except ValueError:
                    pass
            return f"df[{col}] = df[{col}].fillna({val!r})"

    if op == "drop_columns":
        return f"df = df.drop(columns={step.columns!r})"

    if op == "drop_constant_columns":
        return (
            "_const_cols = [c for c in df.columns if df[c].nunique(dropna=False) <= 1]\n"
            "df = df.drop(columns=_const_cols)"
        )

    if op == "handle_outliers":
        col = repr(step.column)
        if step.method == "iqr":
            bounds = (
                f"_q1 = df[{col}].quantile(0.25)\n"
                f"_q3 = df[{col}].quantile(0.75)\n"
                f"_iqr = _q3 - _q1\n"
                f"_lower, _upper = _q1 - {step.threshold} * _iqr, _q3 + {step.threshold} * _iqr"
            )
        else:
            bounds = (
                f"_mean = df[{col}].mean()\n"
                f"_std = df[{col}].std()\n"
                f"_lower = _mean if (_std == 0 or pd.isna(_std)) else _mean - {step.threshold} * _std\n"
                f"_upper = _mean if (_std == 0 or pd.isna(_std)) else _mean + {step.threshold} * _std"
            )
        if step.action == "clip":
            return f"{bounds}\ndf[{col}] = df[{col}].clip(lower=_lower, upper=_upper)"
        return (
            f"{bounds}\n"
            f"df = df[~((df[{col}] < _lower) | (df[{col}] > _upper))].reset_index(drop=True)"
        )

    if op == "clean_text":
        col = repr(step.column)
        lines = [
            f"_na_mask = df[{col}].isna()",
            f"_s = df[{col}].astype('string')",
        ]
        if step.strip:
            lines.append("_s = _s.str.strip()")
        if step.case == "lower":
            lines.append("_s = _s.str.lower()")
        elif step.case == "upper":
            lines.append("_s = _s.str.upper()")
        elif step.case == "title":
            lines.append("_s = _s.str.title()")
        lines.append(f"df[{col}] = _s.where(~_na_mask, pd.NA)")
        return "\n".join(lines)

    if op == "cast_type":
        col = repr(step.column)
        if step.target_type == "numeric":
            return f"df[{col}] = pd.to_numeric(df[{col}], errors='coerce')"
        if step.target_type == "string":
            return (
                f"_na_mask = df[{col}].isna()\n"
                f"df[{col}] = df[{col}].astype('string').where(~_na_mask, pd.NA)"
            )
        if step.target_type == "datetime":
            return f"df[{col}] = pd.to_datetime(df[{col}], errors='coerce')"

    raise ValueError(f"Kod üretilemeyen işlem: {op!r}")


def generate_full_script(filename: str, steps: list[OperationStep]) -> str:
    """Generate a complete, runnable pandas script for all applied steps."""
    suffix = Path(filename).suffix.lower()
    read_call = (
        f"df = pd.read_excel({filename!r})"
        if suffix in (".xlsx", ".xls")
        else f"df = pd.read_csv({filename!r})"
    )
    stem = Path(filename).stem or "dataset"
    out_name = f"cleaned_{stem}.csv"

    lines = [
        "import pandas as pd",
        "",
        f"# 1. Veriyi yükle",
        read_call,
        "",
    ]
    if steps:
        lines.append("# 2. Veri temizleme adımları")
        for idx, step in enumerate(steps, start=1):
            lines.append(f"# Adım {idx}: {step.op}")
            lines.append(generate_code_snippet(step))
            lines.append("")
    else:
        lines.append("# Henüz temizlik adımı uygulanmadı")
        lines.append("")

    lines.append("# 3. Temiz veriyi kaydet")
    lines.append(f"df.to_csv({out_name!r}, index=False)")
    return "\n".join(lines) + "\n"


def generate_multi_file_script(
    source_files: list[str], mode: str, steps: list[OperationStep]
) -> str:
    """Generate a runnable pandas script that deduplicates files by SHA-256, concats them, and applies steps."""
    lines = [
        "import hashlib",
        "from pathlib import Path",
        "import pandas as pd",
        "",
        f"SOURCE_FILES = {source_files!r}",
        "",
        "# 1. Duplicate dosyaları SHA-256 ile atlayarak benzersiz dosyaları yükle",
        "_seen_hashes: set[str] = set()",
        "_dfs: list[pd.DataFrame] = []",
        "for _path_str in SOURCE_FILES:",
        "    _p = Path(_path_str)",
        "    _digest = hashlib.sha256(_p.read_bytes()).hexdigest()",
        "    if _digest in _seen_hashes:",
        "        continue",
        "    _seen_hashes.add(_digest)",
        "    if _p.suffix.lower() in ('.xlsx', '.xls'):",
        "        _dfs.append(pd.read_excel(_p))",
        "    else:",
        "        _dfs.append(pd.read_csv(_p))",
        "",
        "df = pd.concat(_dfs, ignore_index=True)" if mode == "merged" else "df = _dfs[0].copy()",
        "",
    ]

    if steps:
        lines.append("# 2. Veri temizleme adımları")
        for idx, step in enumerate(steps, start=1):
            lines.append(f"# Adım {idx}: {step.op}")
            lines.append(generate_code_snippet(step))
            lines.append("")
    else:
        lines.append("# Henüz temizlik adımı uygulanmadı")
        lines.append("")

    lines.append("# 3. Temiz veriyi kaydet")
    lines.append("df.to_csv('cleaned_merged.csv', index=False)")
    return "\n".join(lines) + "\n"
