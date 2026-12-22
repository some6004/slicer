import asyncio, json, os, re, shutil, struct, tempfile, time, uuid, hmac, hashlib, base64
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool
import subprocess

app = FastAPI(title="Danchu OrcaSlicer Repair", version="1.0.0")
ALLOWED_ORIGINS = [x.strip() for x in os.getenv("ALLOWED_ORIGINS", "https://3d.danchu.me,https://slicer-some6004.vercel.app").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET","POST","OPTIONS"], allow_headers=["Content-Type"], max_age=600)
MAX_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(100 * 1024 * 1024)))
_slots = asyncio.Semaphore(int(os.getenv("MAX_CONCURRENT_REPAIRS", "1")))
ORCA = os.getenv("ORCA_BIN", "/opt/orca/squashfs-root/AppRun")
VERSION = "2.5.4"\nREPAIR_TOKEN_SECRET = os.getenv("REPAIR_TOKEN_SECRET", "")\ndef verify_token(request: Request):\n    if not REPAIR_TOKEN_SECRET: raise HTTPException(503, "수리 서비스 인증 설정이 없습니다.")\n    value = request.headers.get("authorization", "")\n    if not value.startswith("Bearer "): raise HTTPException(401, "수리 인증이 필요합니다.")\n    token = value[7:].split(".")\n    if len(token) != 2: raise HTTPException(401, "수리 인증 형식이 올바르지 않습니다.")\n    payload, signature = token\n    expected = hmac.new(REPAIR_TOKEN_SECRET.encode(), payload.encode(), hashlib.sha256).digest()\n    try: supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))\n    except Exception: raise HTTPException(401, "수리 인증이 올바르지 않습니다.")\n    if not hmac.compare_digest(expected, supplied): raise HTTPException(401, "수리 인증이 올바르지 않습니다.")\n    try: claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))\n    except Exception: raise HTTPException(401, "수리 인증이 올바르지 않습니다.")\n    if claims.get("exp", 0) < int(time.time()) or claims.get("iat", 0) > int(time.time()) + 30: raise HTTPException(401, "수리 인증이 만료되었습니다.")\n    if claims.get("origin") not in ALLOWED_ORIGINS: raise HTTPException(403, "허용되지 않은 사이트입니다.")

def validate_stl(data: bytes):
    if len(data) < 84: raise ValueError("STL 파일 헤더가 손상되었습니다.")
    count = struct.unpack_from("<I", data, 80)[0]
    if count <= 0 or count > 8_000_000: raise ValueError("STL 삼각형 수가 유효하지 않습니다.")
    if 84 + count * 50 > len(data): raise ValueError("STL 삼각형 데이터가 잘렸습니다.")
    return count

def stl_stats(data: bytes):
    count = validate_stl(data)
    edges = {}
    for i in range(count):
        vals = struct.unpack_from("<12fH", data, 84 + i * 50)
        pts = [tuple(round(v, 5) for v in vals[3+j*3:6+j*3]) for j in range(3)]
        for a,b in ((pts[0],pts[1]),(pts[1],pts[2]),(pts[2],pts[0])):
            key = tuple(sorted((a,b)))
            edges[key] = edges.get(key,0)+1
    return {"triangles": count, "boundaryEdges": sum(v==1 for v in edges.values()), "nonManifoldEdges": sum(v>2 for v in edges.values())}

def run_repair(data: bytes):
    validate_stl(data)
    job = Path(tempfile.mkdtemp(prefix="danchu-orca-", dir="/tmp/orca-jobs"))
    try:
        src = job / "input.stl"; src.write_bytes(data)
        cfg = job / "config"; cfg.mkdir()
        cmd = [ORCA, "--datadir", str(cfg), "--repair", "--export-stl", str(src)]
        proc = subprocess.run(cmd, cwd=job, env={**os.environ, "QT_QPA_PLATFORM":"offscreen"}, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False)
        result_path = job / "result.json"
        outputs = list((job / "stl").glob("*.stl")) if (job / "stl").exists() else []
        if proc.returncode != 0 or not outputs:
            detail = (proc.stderr + proc.stdout).decode("utf-8","replace")[-1200:]
            raise RuntimeError("OrcaSlicer 수리 결과를 생성하지 못했습니다: " + detail)
        output = max(outputs, key=lambda p:p.stat().st_size).read_bytes()
        validate_stl(output)
        result = json.loads(result_path.read_text()) if result_path.exists() else {}
        before, after = stl_stats(data), stl_stats(output)
        if after["boundaryEdges"] > before["boundaryEdges"] or after["nonManifoldEdges"] > before["nonManifoldEdges"]:
            raise RuntimeError("수리 결과의 메쉬 검증이 원본보다 나빠져 원본을 유지합니다.")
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
    if not file.filename or not file.filename.lower().endswith(".stl"):
        raise HTTPException(415, "현재 서버 수리는 STL 파일만 지원합니다.")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES: raise HTTPException(413, f"파일은 {MAX_BYTES//(1024*1024)}MB 이하만 처리할 수 있습니다.")
    if not data: raise HTTPException(400, "빈 STL 파일입니다.")
    try: validate_stl(data)
    except ValueError as e: raise HTTPException(400,str(e))
    if _slots.locked(): raise HTTPException(429,"다른 모델을 수리 중입니다. 잠시 후 다시 시도해 주세요.")
    async with _slots:
        try:
            output, info = await run_in_threadpool(run_repair, data)
        except subprocess.TimeoutExpired: raise HTTPException(504,"모델 수리 시간이 초과되었습니다.")
        except RuntimeError as e: raise HTTPException(422,str(e))
        headers = {"X-Orca-Engine":f"OrcaSlicer-{VERSION}","X-Repair-Changed":"true" if info["changed"] else "false","X-Repair-Triangles":str(info["after"]["triangles"])}
        return Response(content=output, media_type="model/stl", headers=headers)
