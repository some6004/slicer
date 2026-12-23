import asyncio, io, json, os, re, shutil, struct, tempfile, time, uuid, hmac, hashlib, base64
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool
import subprocess
import trimesh

app = FastAPI(title="Danchu OrcaSlicer Repair", version="1.0.0")
_configured_origins = [x.strip().rstrip("/") for x in os.getenv("ALLOWED_ORIGINS", "").split(",") if x.strip()]
# Always retain canonical production origins even when a stale Render environment value
# contains only an earlier preview hostname.
ALLOWED_ORIGINS = list(dict.fromkeys(_configured_origins + [
    "https://3d.danchu.me",
    "https://slicer-some6004.vercel.app",
]))
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET","POST","OPTIONS"], allow_headers=["Authorization","Content-Type"], expose_headers=["X-Orca-Engine","X-Repair-Changed","X-Repair-Triangles","X-Repair-Verified"], max_age=600)
MAX_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(100 * 1024 * 1024)))
_slots = asyncio.Semaphore(int(os.getenv("MAX_CONCURRENT_REPAIRS", "1")))
ORCA = os.getenv("ORCA_BIN", "/opt/orca/squashfs-root/AppRun")
VERSION = "2.5.4"
REPAIR_TOKEN_SECRET = os.getenv("REPAIR_TOKEN_SECRET", "")
def verify_token(request: Request):
    if not REPAIR_TOKEN_SECRET: raise HTTPException(503, "수리 서비스 인증 설정이 없습니다.")
    value = request.headers.get("authorization", "")
    if not value.startswith("Bearer "): raise HTTPException(401, "수리 인증이 필요합니다.")
    token = value[7:].split(".")
    if len(token) != 2: raise HTTPException(401, "수리 인증 형식이 올바르지 않습니다.")
    payload, signature = token
    expected = hmac.new(REPAIR_TOKEN_SECRET.encode(), payload.encode(), hashlib.sha256).digest()
    try: supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
    except Exception: raise HTTPException(401, "수리 인증이 올바르지 않습니다.")
    if not hmac.compare_digest(expected, supplied): raise HTTPException(401, "수리 인증이 올바르지 않습니다.")
    try: claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except Exception: raise HTTPException(401, "수리 인증이 올바르지 않습니다.")
    if claims.get("exp", 0) < int(time.time()) or claims.get("iat", 0) > int(time.time()) + 30: raise HTTPException(401, "수리 인증이 만료되었습니다.")
    if claims.get("origin") not in ALLOWED_ORIGINS: raise HTTPException(403, "허용되지 않은 사이트입니다.")

def validate_stl(data: bytes):
    if len(data) < 84: raise ValueError("STL 파일 헤더가 손상되었습니다.")
    count = struct.unpack_from("<I", data, 80)[0]
    if count <= 0 or count > 8_000_000: raise ValueError("STL 삼각형 수가 유효하지 않습니다.")
    if 84 + count * 50 > len(data): raise ValueError("STL 삼각형 데이터가 잘렸습니다.")
    return count

def load_stl_mesh(data: bytes):
    validate_stl(data)
    mesh = trimesh.load(io.BytesIO(data), file_type="stl", force="mesh", process=True)
    if not isinstance(mesh, trimesh.Trimesh) or len(mesh.faces) == 0:
        raise ValueError("STL 메시를 읽을 수 없습니다.")
    import numpy as np
    if not mesh.vertices.size or not np.isfinite(mesh.vertices).all():
        raise ValueError("STL 메시의 좌표 데이터가 올바르지 않습니다.")
    return mesh

def stl_stats(data: bytes):
    triangles = validate_stl(data)
    mesh = load_stl_mesh(data)
    return {
        "triangles": triangles,
        "watertight": bool(mesh.is_watertight),
        "windingConsistent": bool(mesh.is_winding_consistent),
        "volume": bool(mesh.is_volume),
        "extents": [float(value) for value in mesh.extents],
    }

def validate_repaired_mesh(data: bytes, before):
    # Accept a readable, structurally valid STL even when topology defects remain.
    # The browser performs the detailed mesh inspection and labels partial repairs.
    stats = stl_stats(data)
    before_size = before["extents"]
    after_size = stats["extents"]
    model_scale = max(before_size or [0.0])
    for axis, (original, repaired) in enumerate(zip(before_size, after_size)):
        tolerance = max(abs(original) * 0.02, model_scale * 1e-5, 1e-4)
        if abs(repaired - original) > tolerance:
            raise RuntimeError("수리 결과의 외형 크기가 원본과 크게 달라 원본 모델을 유지합니다.")
    return stats

def run_repair(data: bytes):
    validate_stl(data)
    before = stl_stats(data)
    job = Path(tempfile.mkdtemp(prefix="danchu-orca-", dir="/tmp"))
    try:
        src = job / "input.stl"; src.write_bytes(data)
        cfg = job / "config"; cfg.mkdir()
        output_dir = job / "output"; output_dir.mkdir()
        cmd = [ORCA, "--datadir", str(cfg), "--outputdir", str(output_dir), "--repair", "--export-stl", str(src)]
        proc = subprocess.run(cmd, cwd=job, env={**os.environ, "QT_QPA_PLATFORM":"offscreen"}, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False)
        result_path = output_dir / "result.json"
        outputs = list(output_dir.rglob("*.stl"))
        if proc.returncode != 0 or not outputs:
            detail = (proc.stderr + proc.stdout).decode("utf-8","replace")[-1200:]
            raise RuntimeError("OrcaSlicer 수리 결과를 생성하지 못했습니다: " + detail)
        output = max(outputs, key=lambda p:p.stat().st_size).read_bytes()
        validate_stl(output)
        result = json.loads(result_path.read_text()) if result_path.exists() else {}
        if result.get("return_code", 0) not in (0, None):
            raise RuntimeError("OrcaSlicer에서 모델 수리에 실패했습니다: " + str(result.get("error_string", "")))
        after = validate_repaired_mesh(output, before)
        return output, {"engine":"OrcaSlicer","version":VERSION,"before":before,"after":after,"changed": output != data,"engineResult":result}
    finally:
        shutil.rmtree(job, ignore_errors=True)

@app.get("/health")
async def health():
    try:
        p = subprocess.run([ORCA,"--help"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30, env={**os.environ,"QT_QPA_PLATFORM":"offscreen"})
        ok = p.returncode == 0 and b"OrcaSlicer" in p.stdout
        return {"ok":ok,"engine":"OrcaSlicer","version":VERSION}
    except Exception as e: return {"ok":False,"error":str(e),"engine":"OrcaSlicer","version":VERSION}

@app.get("/license")
async def license_info():
    return {"engine":"OrcaSlicer","version":VERSION,"license":"AGPL-3.0-or-later","source":"https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4","binaryRelease":"https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4"}

@app.post("/repair")
async def repair(request: Request, file: UploadFile = File(...)):
    verify_token(request)
    if not file.filename or not file.filename.lower().endswith(".stl"):
        raise HTTPException(415, "현재 서버 수리는 STL 파일만 지원합니다.")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES: raise HTTPException(413, f"파일은 {MAX_BYTES//(1024*1024)}MB 이하만 처리할 수 있습니다.")
    if not data: raise HTTPException(400, "빈 STL 파일입니다.")
    try: validate_stl(data)
    except ValueError as e: raise HTTPException(400,str(e))
    async with _slots:
        try:
            output, info = await run_in_threadpool(run_repair, data)
        except subprocess.TimeoutExpired: raise HTTPException(504,"모델 수리 시간이 초과되었습니다.")
        except RuntimeError as e: raise HTTPException(422,str(e))
        headers = {"X-Orca-Engine":f"OrcaSlicer-{VERSION}","X-Repair-Changed":"true" if info["changed"] else "false","X-Repair-Triangles":str(info["after"]["triangles"]),"X-Repair-Verified":"true"}
        return Response(content=output, media_type="model/stl", headers=headers)
