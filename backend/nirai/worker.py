import time, os, subprocess, tempfile
from pathlib import Path
from sqlalchemy import select
import fitz
from .db import Session, Job
from .exports import export


def extract(path, suffix):
    if suffix != ".pdf":
        return [path.read_text(encoding="utf-8")[:100000]]
    pages = []
    with fitz.open(path, filetype="pdf") as doc:
        if len(doc) > 100:
            raise ValueError("Maximum 100 pages")
        for page in doc:
            text = page.get_text().strip()
            if not text:
                with tempfile.TemporaryDirectory() as temp:
                    png = Path(temp) / "page.png"
                    page.get_pixmap(matrix=fitz.Matrix(2, 2)).save(png)
                    text = subprocess.check_output(
                        [
                            "tesseract",
                            str(png),
                            "stdout",
                            "-l",
                            os.getenv("OCR_LANG", "eng+tam+hin"),
                        ],
                        timeout=45,
                        text=True,
                    )
            pages.append(text[:50000])
    return pages


def process_one(path):
    with Session.begin() as db:
        job = db.scalar(
            select(Job)
            .where(Job.status == "Queued")
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if not job:
            return False
        try:
            if job.data.get("type") == "policy-import":
                pages = extract(path / job.id, job.data["suffix"])
                job.data = {**job.data, "pages": pages, "page_count": len(pages)}
            else:
                content, _ = export(
                    job.data["plan"], job.data["format"], job.data.get("lang", "en")
                )
                (path / job.id).write_bytes(content)
            job.status = "Completed"
        except Exception as e:
            job.status = "Failed"
            job.data = {**job.data, "error": type(e).__name__}
        return True


def run():
    path = Path(os.getenv("UPLOAD_DIR", "uploads"))
    path.mkdir(exist_ok=True)
    while True:
        process_one(path)
        time.sleep(2)


if __name__ == "__main__":
    run()
