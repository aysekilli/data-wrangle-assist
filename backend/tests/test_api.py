from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_full_api_lifecycle() -> None:
    # 1. Health check
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}

    # 2. Load sample dirty dataset
    r = client.post("/api/sessions/sample")
    assert r.status_code == 200
    state = r.json()
    sid = state["session_id"]
    initial_rows = state["health"]["rows"]
    assert state["health"]["duplicate_rows"] > 0

    # 3. Drop duplicates
    r = client.post(
        f"/api/sessions/{sid}/operations",
        json={"op": "drop_duplicates", "keep": "first"},
    )
    assert r.status_code == 200
    after_dup = r.json()
    assert after_dup["health"]["duplicate_rows"] == 0
    assert after_dup["health"]["rows"] < initial_rows
    assert after_dup["health"]["delta_rows"] < 0
    assert len(after_dup["history"]) == 1

    # 4. Fill missing values
    r = client.post(
        f"/api/sessions/{sid}/operations",
        json={"op": "fill_missing", "column": "building_age", "strategy": "median"},
    )
    assert r.status_code == 200
    assert len(r.json()["history"]) == 2

    # 5. Handle outliers
    r = client.post(
        f"/api/sessions/{sid}/operations",
        json={"op": "handle_outliers", "column": "price", "method": "iqr", "threshold": 1.5, "action": "clip"},
    )
    assert r.status_code == 200
    assert len(r.json()["history"]) == 3

    # 6. Correlation & Distribution & Preview
    corr = client.get(f"/api/sessions/{sid}/correlation?method=pearson")
    assert corr.status_code == 200
    assert "price" in corr.json()["columns"]

    dist = client.get(f"/api/sessions/{sid}/distribution?column=city")
    assert dist.status_code == 200
    assert dist.json()["kind"] == "categorical"

    prev = client.get(f"/api/sessions/{sid}/preview?page=1&page_size=20")
    assert prev.status_code == 200
    assert len(prev.json()["rows"]) == 20

    # 7. Export CSV & Code
    csv_resp = client.get(f"/api/sessions/{sid}/export/csv")
    assert csv_resp.status_code == 200
    assert "price" in csv_resp.text

    code_resp = client.get(f"/api/sessions/{sid}/export/code")
    assert code_resp.status_code == 200
    assert "drop_duplicates" in code_resp.text

    # 8. Undo & Reset
    undo_resp = client.post(f"/api/sessions/{sid}/undo")
    assert undo_resp.status_code == 200
    assert len(undo_resp.json()["history"]) == 2

    reset_resp = client.post(f"/api/sessions/{sid}/reset")
    assert reset_resp.status_code == 200
    assert len(reset_resp.json()["history"]) == 0
    assert reset_resp.json()["health"]["rows"] == initial_rows


def test_upload_csv_and_invalid_file() -> None:
    csv_bytes = b"col_a,col_b\n1,hello\n1,hello\n2,world\n"
    r = client.post(
        "/api/sessions/upload",
        files={"file": ("my_data.csv", csv_bytes, "text/csv")},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["filename"] == "my_data.csv"
    assert data["health"]["rows"] == 3
    assert data["health"]["duplicate_rows"] == 1

    bad = client.post(
        "/api/sessions/upload",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad.status_code == 400
