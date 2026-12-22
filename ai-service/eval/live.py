"""Send only synthetic questions through the actual gateway. No mock fallback."""
import csv, json, re, time
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

root = Path(__file__).resolve().parents[2]
cases = json.loads(Path(__file__).with_name("vietnamese.json").read_text(encoding="utf8"))
out = root / ".ops" / datetime.now().strftime("rag-%Y%m%d-%H%M%S")
out.mkdir(parents=True)
rows = []
print(out, flush=True)
for question, source, expected in cases:
    started = time.perf_counter()
    row = dict(question=question, expectedSource=source, expected=expected, status=0, origin="",
               model="", sources=[], answer="", retrieval=False, passed=False, ms=0)
    try:
        request = Request("http://127.0.0.1:8080/api/v1/chat",
                          json.dumps({"message": question}).encode(), {"Content-Type":"application/json"})
        with urlopen(request, timeout=130) as response:
            data = json.load(response)["data"]
            row.update(status=response.status, origin=data["answerOrigin"], model=data.get("actualModel"),
                       sources=data["sources"], answer=data["content"])
        if source:
            row["retrieval"] = any(source in (s.get("url") or "") for s in row["sources"])
            pattern = (r"(?<!\d)" + expected + r"(?!\d)" if expected.isdigit()
                       else r"(?<!\w)" + re.escape(expected) + r"(?!\w)")
            row["passed"] = row["retrieval"] and bool(re.search(pattern,row["answer"],re.I))
        else:
            # No matching evidence is still expected, but the model now writes the refusal.
            row["retrieval"] = expected == "NO_RESULTS" and not row["sources"]
            row["passed"] = bool(row["retrieval"] and row["origin"] == "MODEL"
                                 and re.search(r"không thể|chỉ (có thể |hỗ trợ|tư vấn)|ngoài (phạm vi|lĩnh vực)|không hỗ trợ|chưa thể",
                                               row["answer"], re.I))
    except HTTPError as exc:
        row["status"] = exc.code
    except (URLError, TimeoutError, ValueError, KeyError):
        row["status"] = 0
    row["ms"] = round((time.perf_counter()-started)*1000)
    rows.append(row)
    (out/"results.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2), encoding="utf8")
    with (out/"results.csv").open("w",encoding="utf-8-sig",newline="") as fp:
        writer=csv.DictWriter(fp,fieldnames=list(row))
        writer.writeheader()
        writer.writerows({**r,"sources":json.dumps(r["sources"],ensure_ascii=False)} for r in rows)
    print(len(rows),row["status"],row["origin"],row["passed"],row["ms"],flush=True)
    time.sleep(4)
print("Passed",sum(r["passed"] for r in rows),"/",len(rows))
