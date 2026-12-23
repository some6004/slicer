import json
import sys
from pathlib import Path

import main


def main_cli():
    if len(sys.argv) != 3:
        print(json.dumps({"error": "사용법: repair_cli.py input.stl output.stl"}, ensure_ascii=False))
        return 2
    source = Path(sys.argv[1])
    destination = Path(sys.argv[2])
    try:
        data = source.read_bytes()
        output, info = main.run_repair(data)
        destination.write_bytes(output)
        print(json.dumps({
            "ok": True,
            "changed": bool(info.get("changed")),
            "triangles": int(info.get("after", {}).get("triangles", 0)),
            "bytes": len(output),
            "engine": info.get("engine", "OrcaSlicer"),
            "version": info.get("version", "2.5.4"),
        }, ensure_ascii=False))
        return 0
    except Exception as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main_cli())
