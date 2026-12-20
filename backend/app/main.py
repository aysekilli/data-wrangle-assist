from __future__ import annotations

import io
from pathlib import Path
import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, StreamingResponse

from .analytics import (
    compute_correlation,
    compute_distribution,
    compute_outliers_preview,
    compute_preview,
)
from .models import BatchState, OperationStep, SessionState
from .session_store import SessionStore, create_sample_batch_files, create_sample_df

app = FastAPI(title="Data Wrangle Assist API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

store = SessionStore()


def _parse_uploaded_file(filename: str, raw_bytes: bytes) -> pd.DataFrame:
    if not raw_bytes:
        raise ValueError("Yüklenen dosya boş.")
    suffix = Path(filename).suffix.lower()
    if suffix in (".xlsx", ".xls"):
        try:
            df = pd.read_excel(io.BytesIO(raw_bytes))
        except Exception as exc:
            raise ValueError(f"Excel dosyası okunamadı: {exc}") from exc
    elif suffix == ".csv":
        df = None
        last_err: Exception | None = None
        for encoding in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                text = raw_bytes.decode(encoding)
                df = pd.read_csv(io.StringIO(text), sep=None, engine="python")
                break
            except Exception as exc:
                last_err = exc
        if df is None:
            raise ValueError(f"CSV dosyası okunamadı: {last_err}")
    else:
        raise ValueError(f"Desteklenmeyen dosya formatı: {suffix or 'bilinmiyor'}. Lütfen .csv veya .xlsx yükleyin.")

    if df.empty or len(df.columns) == 0:
        raise ValueError("Dosyada okunabilir veri bulunamadı.")
    df.columns = [str(c) for c in df.columns]
    return df


@app.get("/api/health")
def api_health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/sessions/upload", response_model=SessionState)
async def upload_file(file: UploadFile = File(...)) -> SessionState:
    filename = file.filename or "dataset.csv"
    raw_bytes = await file.read()
    try:
        df = _parse_uploaded_file(filename, raw_bytes)
        return store.create_session(filename, df)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/sessions/sample", response_model=SessionState)
def load_sample() -> SessionState:
    df = create_sample_df()
    return store.create_session("housing_dirty.csv", df)


@app.get("/api/sessions/{sid}/state", response_model=SessionState)
def get_state(sid: str) -> SessionState:
    try:
        return store.get_state(sid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/sessions/{sid}/operations", response_model=SessionState)
def apply_step(sid: str, step: OperationStep) -> SessionState:
    try:
        return store.apply_step(sid, step)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/sessions/{sid}/undo", response_model=SessionState)
def undo_step(sid: str) -> SessionState:
    try:
        return store.undo(sid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/sessions/{sid}/reset", response_model=SessionState)
def reset_session(sid: str) -> SessionState:
    try:
        return store.reset(sid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/sessions/{sid}/preview")
def get_preview(
    sid: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> dict:
    try:
        session = store.get_session(sid)
        return compute_preview(session.current_df, page=page, page_size=page_size)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/sessions/{sid}/correlation")
def get_correlation(
    sid: str,
    method: str = Query("pearson"),
) -> dict:
    try:
        session = store.get_session(sid)
        return compute_correlation(session.current_df, method=method)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/sessions/{sid}/distribution")
def get_distribution(
    sid: str,
    column: str = Query(...),
    bins: int = Query(30, ge=5, le=100),
) -> dict:
    try:
        session = store.get_session(sid)
        return compute_distribution(session.current_df, column=column, bins=bins)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/sessions/{sid}/outliers")
def get_outliers(
    sid: str,
    column: str = Query(...),
    method: str = Query("iqr"),
    threshold: float = Query(1.5, gt=0),
) -> dict:
    try:
        session = store.get_session(sid)
        return compute_outliers_preview(
            session.current_df, column=column, method=method, threshold=threshold
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/sessions/{sid}/export/csv")
def export_csv(sid: str) -> StreamingResponse:
    try:
        session = store.get_session(sid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    stem = Path(session.filename).stem or "dataset"
    out_filename = f"cleaned_{stem}.csv"
    buf = io.StringIO()
    session.current_df.to_csv(buf, index=False)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue().encode("utf-8-sig")]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{out_filename}"'},
    )


@app.get("/api/sessions/{sid}/export/code")
def export_code(sid: str) -> PlainTextResponse:
    try:
        state = store.get_state(sid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    stem = Path(state.filename).stem or "dataset"
    out_filename = f"clean_{stem}.py"
    return PlainTextResponse(
        content=state.full_code,
        media_type="text/x-python; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{out_filename}"'},
    )


# ---- Multi-file batch endpoints ----


@app.post("/api/batches/upload", response_model=BatchState)
async def upload_batch(files: list[UploadFile] = File(...)) -> BatchState:
    if not files:
        raise HTTPException(status_code=400, detail="En az bir dosya yüklenmelidir.")
    entries: list[tuple[str, bytes, pd.DataFrame]] = []
    try:
        for file in files:
            filename = file.filename or "dataset.csv"
            raw_bytes = await file.read()
            df = _parse_uploaded_file(filename, raw_bytes)
            entries.append((filename, raw_bytes, df))
        return store.create_batch(entries)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/batches/sample", response_model=BatchState)
def load_sample_batch() -> BatchState:
    return store.create_batch(create_sample_batch_files())


@app.get("/api/batches/{bid}/state", response_model=BatchState)
def get_batch_state(bid: str) -> BatchState:
    try:
        return store.get_batch_state(bid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/batches/{bid}/delete-duplicates", response_model=BatchState)
def delete_batch_duplicates(bid: str) -> BatchState:
    try:
        return store.delete_duplicate_files(bid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.delete("/api/batches/{bid}/files/{file_id}", response_model=BatchState)
def delete_batch_file(bid: str, file_id: str) -> BatchState:
    try:
        return store.delete_batch_file(bid, file_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/batches/{bid}/reset", response_model=BatchState)
def reset_batch(bid: str) -> BatchState:
    try:
        return store.reset_batch(bid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/batches/{bid}/select/{file_id}", response_model=BatchState)
def select_batch_file(bid: str, file_id: str) -> BatchState:
    try:
        return store.select_batch_file(bid, file_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/batches/{bid}/merge", response_model=BatchState)
def merge_batch_files(bid: str) -> BatchState:
    try:
        return store.merge_batch_files(bid)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
