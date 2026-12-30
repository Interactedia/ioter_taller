from pathlib import Path
import re, sys
root = Path(__file__).resolve().parent
files = sorted(root.glob("ADR-*.md"))
files += sorted((root.parent / "fin01").glob("ADR-*.md"))
if [p.name.split("-")[1] for p in files] != [f"{i:02d}" for i in range(1, 16)]:
    raise SystemExit("Se requieren los ADR 01 a 15 en orden y sin duplicados")
records = {}
for p in files:
    content = p.read_text(encoding="utf-8")
    n = p.name.split("-")[1]
    version = re.search(r"\*\*Versión:\*\* (\S+)", content).group(1)
    status = re.search(r"\*\*Estado:\*\* (\S+)", content).group(1)
    dep = re.search(r"\*\*Dependencias para cierre:\*\* ([^\n]+)", content).group(1)
    records[n] = (p, content, version, status, re.findall(r"\b\d{2}\b", dep))
draft = "--borrador" in sys.argv
if not draft:
    for n,(p,c,v,st,deps) in records.items():
        if st != "APROBADO" or v.startswith("0."): raise SystemExit(f"{p.name}: no aprobado")
        for d in deps:
            if records[d][3] != "APROBADO" or f"ADR-{d}@{records[d][2]}" not in c:
                raise SystemExit(f"{p.name}: falta confirmar dependencia ADR-{d}@{records[d][2]}")
header = "# IOTER Taller — Especificación consolidada\n\nEstado: " + ("BORRADOR NO AUTORIZADO" if draft else "APROBADA DOCUMENTALMENTE") + "\n\n"
header += "\n".join(f"- {p.stem}: {v} ({st})" for p,c,v,st,deps in records.values())
if draft:
    header += "\n\n---\n\n" + (root / "00-INDICE-MAESTRO.md").read_text(encoding="utf-8")
output = root / ("ESPECIFICACION-BORRADOR.md" if draft else "ESPECIFICACION-APROBADA.md")
output.write_text(header + "\n\n---\n\n" + "\n\n---\n\n".join(c for p,c,v,st,deps in records.values()), encoding="utf-8")
if draft and (root / "DECISIONES-PENDIENTES.md").exists():
    with output.open("a", encoding="utf-8") as f: f.write("\n\n---\n\n" + (root / "DECISIONES-PENDIENTES.md").read_text(encoding="utf-8"))
print(output)
