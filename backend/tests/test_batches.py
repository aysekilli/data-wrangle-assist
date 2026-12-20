from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_sample_batch_dedup_merge_and_code_export() -> None:
    # 1. Load sample 4-file batch (2 exact duplicates)
    r = client.post("/api/batches/sample")
    assert r.status_code == 200
    batch = r.json()
    bid = batch["batch_id"]
    assert batch["health"]["total_files"] == 4
    assert batch["health"]["duplicate_files"] == 2
    assert batch["health"]["unique_files"] == 2
    assert batch["health"]["schemas_match"] is True

    # 2. Delete exact duplicate files
    r = client.post(f"/api/batches/{bid}/delete-duplicates")
    assert r.status_code == 200
    dedup = r.json()
    assert dedup["health"]["total_files"] == 2
    assert dedup["health"]["duplicate_files"] == 0
    assert dedup["health"]["delta_files"] == -2
    assert dedup["health"]["delta_duplicate_files"] == -2

    # 3. Merge active files (180 + 200 = 380 rows)
    r = client.post(f"/api/batches/{bid}/merge")
    assert r.status_code == 200
    merged = r.json()
    assert merged["active_mode"] == "merged"
    sess = merged["active_session"]
    assert sess["health"]["rows"] == 380
    sid = sess["session_id"]

    # 4. Apply drop_duplicates on merged session
    op_resp = client.post(
        f"/api/sessions/{sid}/operations",
        json={"op": "drop_duplicates", "keep": "first"},
    )
    assert op_resp.status_code == 200
    assert op_resp.json()["health"]["duplicate_rows"] == 0

    # 5. Export python script and verify syntax + contents
    code_resp = client.get(f"/api/sessions/{sid}/export/code")
    assert code_resp.status_code == 200
    code = code_resp.text
    assert "hashlib.sha256" in code
    assert "pd.concat" in code
    assert "drop_duplicates" in code
    compile(code, "<batch_script>", "exec")


def test_upload_multiple_csv_select_delete_and_reset() -> None:
    csv1 = b"a,b\n1,x\n2,y\n"
    csv2 = b"a,b\n3,z\n"
    r = client.post(
        "/api/batches/upload",
        files=[
            ("files", ("part1.csv", csv1, "text/csv")),
            ("files", ("part1_dup.csv", csv1, "text/csv")),
            ("files", ("part2.csv", csv2, "text/csv")),
        ],
    )
    assert r.status_code == 200
    batch = r.json()
    bid = batch["batch_id"]
    assert batch["health"]["total_files"] == 3
    assert batch["health"]["duplicate_files"] == 1

    # Select part2.csv
    part2_id = batch["files"][2]["file_id"]
    sel = client.post(f"/api/batches/{bid}/select/{part2_id}")
    assert sel.status_code == 200
    assert sel.json()["active_file_id"] == part2_id
    assert sel.json()["active_session"]["filename"] == "part2.csv"

    # Delete part1_dup.csv
    dup_id = batch["files"][1]["file_id"]
    d = client.delete(f"/api/batches/{bid}/files/{dup_id}")
    assert d.status_code == 200
    assert d.json()["health"]["total_files"] == 2
    assert d.json()["health"]["duplicate_files"] == 0

    # Reset batch restores all 3 files
    res = client.post(f"/api/batches/{bid}/reset")
    assert res.status_code == 200
    assert res.json()["health"]["total_files"] == 3
    assert res.json()["health"]["duplicate_files"] == 1
