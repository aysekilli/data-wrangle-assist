from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
import uuid
import numpy as np
import pandas as pd

from .analytics import compute_columns, compute_health
from .models import (
    BatchFileInfo,
    BatchHealth,
    BatchState,
    HealthSummary,
    OperationStep,
    SessionState,
    StepRecord,
)
from .operations import (
    apply_operation,
    generate_code_snippet,
    generate_full_script,
    generate_multi_file_script,
)


@dataclass
class Session:
    session_id: str
    filename: str
    original_df: pd.DataFrame
    current_df: pd.DataFrame
    initial_health: HealthSummary
    steps: list[StepRecord] = field(default_factory=list)
    source_files: list[str] | None = None


@dataclass
class BatchFile:
    file_id: str
    filename: str
    size_bytes: int
    sha256: str
    df: pd.DataFrame


@dataclass
class Batch:
    batch_id: str
    original_files: list[BatchFile]
    active_files: list[BatchFile]
    initial_health: BatchHealth
    active_file_id: str | None
    active_mode: str  # "single_file" | "merged"
    active_session_id: str


def create_sample_df() -> pd.DataFrame:
    """Create a deterministic ~600-row dirty housing dataset for instant testing."""
    rng = np.random.default_rng(42)
    n = 565

    area_sqm = rng.normal(115, 28, n).clip(40, 260).round(1)
    income = (area_sqm * 380 + rng.normal(12000, 6500, n)).clip(15000, 180000).round(0)
    age = rng.integers(1, 55, n).astype(float)
    rooms = np.clip(np.round(area_sqm / 35), 1, 7).astype(int)
    price = (area_sqm * 3200 + income * 1.6 - age * 1100 + rng.normal(0, 25000, n)).round(0)

    city_variants = [
        "Istanbul",
        " istanbul ",
        "ISTANBUL",
        "Ankara",
        "ankara ",
        "Izmir",
        " izmir",
        "Bursa",
    ]
    cities = rng.choice(city_variants, size=n, p=[0.22, 0.14, 0.10, 0.18, 0.10, 0.12, 0.08, 0.06])
    property_type = rng.choice(["Daire", "Villa", "Rezidans"], size=n, p=[0.74, 0.16, 0.10])

    df = pd.DataFrame(
        {
            "city": cities.astype(object),
            "property_type": property_type.astype(object),
            "area_sqm": area_sqm,
            "rooms_str": [str(r) for r in rooms],
            "building_age": age,
            "monthly_income": income,
            "price": price,
            "country": ["Turkey"] * n,
        }
    )

    # Inject missing values
    for col, rate in [("area_sqm", 0.05), ("building_age", 0.08), ("monthly_income", 0.06), ("city", 0.04)]:
        mask = rng.random(n) < rate
        df.loc[mask, col] = np.nan

    # Inject clear outliers in price & area_sqm
    outlier_idx = rng.choice(n, size=10, replace=False)
    df.loc[outlier_idx[:5], "price"] = rng.uniform(2_200_000, 4_500_000, size=5).round(0)
    df.loc[outlier_idx[5:], "area_sqm"] = rng.uniform(520, 880, size=5).round(1)

    # Inject 35 exact duplicate rows -> 600 rows total
    dup_rows = df.sample(n=35, random_state=42)
    df = pd.concat([df, dup_rows], ignore_index=True)
    return df


def _make_sales_df(rng: np.random.Generator, n_base: int, n_dup: int, quarter: str) -> pd.DataFrame:
    dates = pd.date_range("2026-01-01" if quarter == "Q1" else "2026-04-01", periods=n_base, freq="12h")
    cities = rng.choice(
        ["Istanbul", " istanbul ", "Ankara", "ankara ", "Izmir"],
        size=n_base,
        p=[0.30, 0.15, 0.25, 0.10, 0.20],
    )
    categories = rng.choice(["Elektronik", "Moda", "Ev"], size=n_base, p=[0.45, 0.35, 0.20])
    units = rng.integers(1, 20, size=n_base).astype(float)
    revenue = (units * rng.uniform(120, 450, size=n_base)).round(2)

    df = pd.DataFrame(
        {
            "date": dates.strftime("%Y-%m-%d"),
            "city": cities.astype(object),
            "category": categories.astype(object),
            "units": units,
            "revenue": revenue,
            "country": ["Turkey"] * n_base,
        }
    )

    miss_mask = rng.random(n_base) < 0.06
    df.loc[miss_mask, "units"] = np.nan
    city_miss = rng.random(n_base) < 0.04
    df.loc[city_miss, "city"] = np.nan

    out_idx = rng.choice(n_base, size=3, replace=False)
    df.loc[out_idx, "revenue"] = rng.uniform(45000, 85000, size=3).round(2)

    dups = df.sample(n=n_dup, random_state=7)
    return pd.concat([df, dups], ignore_index=True)


def create_sample_batch_files() -> list[tuple[str, bytes, pd.DataFrame]]:
    """Create a deterministic 4-file sample set containing 2 exact duplicate CSV files."""
    rng = np.random.default_rng(7)
    df_q1 = _make_sales_df(rng, n_base=165, n_dup=15, quarter="Q1")  # 180 rows
    df_q2 = _make_sales_df(rng, n_base=185, n_dup=15, quarter="Q2")  # 200 rows

    bytes_q1 = df_q1.to_csv(index=False).encode("utf-8")
    bytes_q2 = df_q2.to_csv(index=False).encode("utf-8")

    return [
        ("sales_q1.csv", bytes_q1, df_q1),
        ("sales_q1_copy.csv", bytes_q1, df_q1.copy()),
        ("sales_q2.csv", bytes_q2, df_q2),
        ("sales_q2_backup.csv", bytes_q2, df_q2.copy()),
    ]


def _build_batch_info(
    files: list[BatchFile], initial_health: BatchHealth | None = None
) -> tuple[list[BatchFileInfo], BatchHealth]:
    seen_hashes: dict[str, str] = {}
    file_infos: list[BatchFileInfo] = []
    duplicate_files = 0
    total_rows = 0
    total_bytes = 0

    for bf in files:
        is_dup = bf.sha256 in seen_hashes
        dup_of = seen_hashes.get(bf.sha256)
        if not is_dup:
            seen_hashes[bf.sha256] = bf.filename
        else:
            duplicate_files += 1

        h = compute_health(bf.df)
        total_rows += h.rows
        total_bytes += bf.size_bytes
        file_infos.append(
            BatchFileInfo(
                file_id=bf.file_id,
                filename=bf.filename,
                size_bytes=bf.size_bytes,
                sha256=bf.sha256,
                rows=h.rows,
                cols=h.cols,
                missing_pct=h.missing_pct,
                duplicate_rows=h.duplicate_rows,
                is_duplicate_file=is_dup,
                duplicate_of=dup_of,
                columns=[str(c) for c in bf.df.columns],
            )
        )

    schemas = {tuple(str(c) for c in bf.df.columns) for bf in files}
    schemas_match = len(schemas) <= 1
    total_files = len(files)
    unique_files = total_files - duplicate_files
    total_size_kb = round(total_bytes / 1024, 2)

    delta_files = total_files - initial_health.total_files if initial_health else 0
    delta_dup = duplicate_files - initial_health.duplicate_files if initial_health else 0

    health = BatchHealth(
        total_files=total_files,
        duplicate_files=duplicate_files,
        unique_files=unique_files,
        total_rows=total_rows,
        total_size_kb=total_size_kb,
        schemas_match=schemas_match,
        delta_files=delta_files,
        delta_duplicate_files=delta_dup,
    )
    return file_infos, health


class SessionStore:
    def __init__(self) -> None:
        self._sessions: dict[str, Session] = {}
        self._batches: dict[str, Batch] = {}

    def create_session(
        self, filename: str, df: pd.DataFrame, source_files: list[str] | None = None
    ) -> SessionState:
        sid = uuid.uuid4().hex[:12]
        orig = df.copy()
        initial_health = compute_health(orig)
        session = Session(
            session_id=sid,
            filename=filename,
            original_df=orig,
            current_df=orig.copy(),
            initial_health=initial_health,
            steps=[],
            source_files=source_files,
        )
        self._sessions[sid] = session
        return self._to_state(session)

    def get_session(self, sid: str) -> Session:
        if sid not in self._sessions:
            raise KeyError(f"Oturum bulunamadı: {sid}")
        return self._sessions[sid]

    def get_state(self, sid: str) -> SessionState:
        return self._to_state(self.get_session(sid))

    def apply_step(self, sid: str, step: OperationStep) -> SessionState:
        session = self.get_session(sid)
        new_df, summary = apply_operation(session.current_df, step)
        code = generate_code_snippet(step)
        record = StepRecord(
            index=len(session.steps) + 1,
            step=step,
            summary=summary,
            code=code,
        )
        session.current_df = new_df
        session.steps.append(record)
        return self._to_state(session)

    def undo(self, sid: str) -> SessionState:
        session = self.get_session(sid)
        if not session.steps:
            return self._to_state(session)
        remaining = [r.step for r in session.steps[:-1]]
        df = session.original_df.copy()
        new_records: list[StepRecord] = []
        for idx, step in enumerate(remaining, start=1):
            df, summary = apply_operation(df, step)
            new_records.append(
                StepRecord(
                    index=idx,
                    step=step,
                    summary=summary,
                    code=generate_code_snippet(step),
                )
            )
        session.current_df = df
        session.steps = new_records
        return self._to_state(session)

    def reset(self, sid: str) -> SessionState:
        session = self.get_session(sid)
        session.current_df = session.original_df.copy()
        session.steps = []
        return self._to_state(session)

    def _to_state(self, session: Session) -> SessionState:
        health = compute_health(session.current_df, session.initial_health)
        columns = compute_columns(session.current_df)
        raw_steps = [r.step for r in session.steps]
        if session.source_files:
            full_code = generate_multi_file_script(session.source_files, "merged", raw_steps)
        else:
            full_code = generate_full_script(session.filename, raw_steps)
        return SessionState(
            session_id=session.session_id,
            filename=session.filename,
            health=health,
            initial_health=session.initial_health,
            columns=columns,
            history=session.steps,
            full_code=full_code,
        )

    # ---- Multi-file batch management ----

    def create_batch(self, entries: list[tuple[str, bytes, pd.DataFrame]]) -> BatchState:
        if not entries:
            raise ValueError("En az bir dosya yüklenmelidir.")
        bid = uuid.uuid4().hex[:12]
        batch_files: list[BatchFile] = []
        for filename, raw_bytes, df in entries:
            digest = hashlib.sha256(raw_bytes).hexdigest()
            batch_files.append(
                BatchFile(
                    file_id=uuid.uuid4().hex[:10],
                    filename=filename,
                    size_bytes=len(raw_bytes),
                    sha256=digest,
                    df=df.copy(),
                )
            )
        _, initial_health = _build_batch_info(batch_files)
        first = batch_files[0]
        first_session = self.create_session(first.filename, first.df)
        batch = Batch(
            batch_id=bid,
            original_files=list(batch_files),
            active_files=list(batch_files),
            initial_health=initial_health,
            active_file_id=first.file_id,
            active_mode="single_file",
            active_session_id=first_session.session_id,
        )
        self._batches[bid] = batch
        return self._to_batch_state(batch)

    def _get_batch(self, bid: str) -> Batch:
        if bid not in self._batches:
            raise KeyError(f"Dosya grubu bulunamadı: {bid}")
        return self._batches[bid]

    def get_batch_state(self, bid: str) -> BatchState:
        return self._to_batch_state(self._get_batch(bid))

    def delete_duplicate_files(self, bid: str) -> BatchState:
        batch = self._get_batch(bid)
        seen: set[str] = set()
        kept: list[BatchFile] = []
        for bf in batch.active_files:
            if bf.sha256 not in seen:
                seen.add(bf.sha256)
                kept.append(bf)
        batch.active_files = kept
        self._sync_active_session_after_file_change(batch)
        return self._to_batch_state(batch)

    def delete_batch_file(self, bid: str, file_id: str) -> BatchState:
        batch = self._get_batch(bid)
        if len(batch.active_files) <= 1:
            raise ValueError("En az bir dosya kalmalıdır.")
        remaining = [f for f in batch.active_files if f.file_id != file_id]
        if len(remaining) == len(batch.active_files):
            raise ValueError(f"Dosya bulunamadı: {file_id}")
        batch.active_files = remaining
        self._sync_active_session_after_file_change(batch)
        return self._to_batch_state(batch)

    def reset_batch(self, bid: str) -> BatchState:
        batch = self._get_batch(bid)
        batch.active_files = list(batch.original_files)
        first = batch.active_files[0]
        sess = self.create_session(first.filename, first.df)
        batch.active_file_id = first.file_id
        batch.active_mode = "single_file"
        batch.active_session_id = sess.session_id
        return self._to_batch_state(batch)

    def select_batch_file(self, bid: str, file_id: str) -> BatchState:
        batch = self._get_batch(bid)
        target = next((f for f in batch.active_files if f.file_id == file_id), None)
        if target is None:
            raise ValueError(f"Dosya bulunamadı: {file_id}")
        sess = self.create_session(target.filename, target.df)
        batch.active_file_id = target.file_id
        batch.active_mode = "single_file"
        batch.active_session_id = sess.session_id
        return self._to_batch_state(batch)

    def merge_batch_files(self, bid: str) -> BatchState:
        batch = self._get_batch(bid)
        merged_df = pd.concat([f.df for f in batch.active_files], ignore_index=True)
        merged_name = f"merged_{len(batch.active_files)}_files.csv"
        source_names = [f.filename for f in batch.original_files]
        sess = self.create_session(merged_name, merged_df, source_files=source_names)
        batch.active_file_id = None
        batch.active_mode = "merged"
        batch.active_session_id = sess.session_id
        return self._to_batch_state(batch)

    def _sync_active_session_after_file_change(self, batch: Batch) -> None:
        if batch.active_mode == "merged":
            merged_df = pd.concat([f.df for f in batch.active_files], ignore_index=True)
            merged_name = f"merged_{len(batch.active_files)}_files.csv"
            source_names = [f.filename for f in batch.original_files]
            sess = self.create_session(merged_name, merged_df, source_files=source_names)
            batch.active_session_id = sess.session_id
            return

        still_exists = any(f.file_id == batch.active_file_id for f in batch.active_files)
        if not still_exists:
            first = batch.active_files[0]
            sess = self.create_session(first.filename, first.df)
            batch.active_file_id = first.file_id
            batch.active_session_id = sess.session_id

    def _to_batch_state(self, batch: Batch) -> BatchState:
        file_infos, health = _build_batch_info(batch.active_files, batch.initial_health)
        active_session = self.get_state(batch.active_session_id)
        return BatchState(
            batch_id=batch.batch_id,
            files=file_infos,
            health=health,
            initial_health=batch.initial_health,
            active_file_id=batch.active_file_id,
            active_mode=batch.active_mode,  # type: ignore[arg-type]
            active_session=active_session,
        )
