from io import BytesIO
from docx import Document
from openpyxl import Workbook
from weasyprint import HTML
from xml.sax.saxutils import escape


def export(plan, fmt, lang):
    p = plan["snapshot"]["project"]
    output = BytesIO()

    def money(n):
        return f"INR {n / 10_000_000:.2f} lakh"

    title = {
        "en": "Draft Detailed Project Report",
        "ta": "வரைவு திட்ட அறிக்கை",
        "hi": "प्रारूप परियोजना रिपोर्ट",
    }.get(lang, "Draft Detailed Project Report")
    heading = [
        "DRAFT – Fictional data; no sanction or payment implied.",
        p["name"],
        p["district"] + ", " + p["state"],
        "Agency: " + p["data"]["agency"],
        "Households: "
        + str(
            p["data"]["households"]
            if p["data"]["households"] is not None
            else "Unknown"
        ),
        "Total: "
        + money(plan["total"])
        + " | Proposed: "
        + money(plan["covered"])
        + " | Gap: "
        + money(plan["gap"]),
    ]
    lines = [["Work", "Cost (lakh)", "Sources (lakh)", "Gap (lakh)"]] + [
        [
            i["name"],
            f"{i['cost'] / 10_000_000:.2f}",
            "; ".join(
                f"{k}: {v / 10_000_000:.2f}" for k, v in i["allocations"].items()
            ),
            f"{i['gap'] / 10_000_000:.2f}",
        ]
        for i in plan["lines"]
    ]
    clauses = [
        f"{c['fund']} v{c['rule']['version']}, {c['rule']['data']['clause']}, page {c['rule']['data']['page']}: {c['status']}. "
        + "; ".join(x["check"] + ": " + x["fact"] for x in c["checks"])
        for c in plan["checks"]
    ]
    if fmt == "docx":
        d = Document()
        d.add_heading(title, 0)
        for h in heading:
            d.add_paragraph(h)
        table = d.add_table(rows=0, cols=4)
        table.style = "Table Grid"
        for row in lines:
            for cell, val in zip(table.add_row().cells, row):
                cell.text = val
        d.add_heading("Evidence and clauses", 1)
        for c in clauses:
            d.add_paragraph(c)
        d.save(output)
        media = (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
    elif fmt == "xlsx":
        w = Workbook()
        s = w.active
        s.title = "Draft budget"
        s.append([title])
        for h in heading:
            s.append([h])
        s.append(lines[0])
        for i in plan["lines"]:
            s.append(
                [
                    i["name"],
                    i["cost"] / 10_000_000,
                    "; ".join(
                        f"{k}: {v / 10_000_000:.2f}"
                        for k, v in i["allocations"].items()
                    ),
                    i["gap"] / 10_000_000,
                ]
            )
        for col, width in zip("ABCD", [38, 18, 65, 18]):
            s.column_dimensions[col].width = width
        c = w.create_sheet("Clauses")
        for clause in clauses:
            c.append([clause])
        c.column_dimensions["A"].width = 100
        w.save(output)
        media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    elif fmt == "pdf":
        headers = "".join("<th>" + escape(v) + "</th>" for v in lines[0])
        body = "".join(
            "<tr>" + "".join("<td>" + escape(v) + "</td>" for v in row) + "</tr>"
            for row in lines[1:]
        )
        paragraphs = "".join("<p>" + escape(x) + "</p>" for x in heading)
        citations = "".join("<li>" + escape(x) + "</li>" for x in clauses)
        html = f"""<!doctype html><html lang="{lang if lang in ("en", "ta", "hi") else "en"}"><meta charset="utf-8"><style>
        @page {{ size:A4; margin:18mm; @bottom-center {{ content: "NIRAI AI  •  Draft  |  " counter(page); color:#617484; font-size:9pt; }} }}
        body {{ font-family: 'Noto Sans', 'Noto Sans Tamil', 'Noto Sans Devanagari', sans-serif; font-size:10pt; color:#183247; line-height:1.5 }}
        h1 {{ font-size:23pt; color:#102c45; margin:0 0 12px; }} h2 {{font-size:14pt; margin-top:18px;}}
        p {{ margin:5px 0; }} table {{width:100%;border-collapse:collapse;margin-top:14px;table-layout:fixed}}
        th,td {{border:1px solid #cbd6db;padding:7px;overflow-wrap:break-word;text-align:left;vertical-align:top;}}
        th {{background:#dcece9;}} th:nth-child(1) {{width:24%}} th:nth-child(2),th:nth-child(4) {{width:16%}}
        tr,li {{break-inside:avoid;}} li {{margin-bottom:5px;}}
        </style><h1>{escape(title)}</h1>{paragraphs}<table><thead><tr>{headers}</tr></thead><tbody>{body}</tbody></table>
        <h2>Evidence and cited clauses</h2><ul>{citations}</ul><p>Planning date: {escape(p["data"]["date"])} · Financial year: {escape(p["data"]["fy"])}</p>
        <p>Actual sanctions, expenditure and formal approvals are not implied. Missing baseline data and unresolved requirements remain open for review.</p></html>"""
        output.write(HTML(string=html).write_pdf())
        media = "application/pdf"
    else:
        raise ValueError("Unknown file format")
    return output.getvalue(), media
