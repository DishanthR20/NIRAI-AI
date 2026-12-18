FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app/backend
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-tam tesseract-ocr-hin fonts-noto-core libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.lock /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY backend backend
COPY migrations migrations
COPY alembic.ini .
COPY sample sample
RUN mkdir -p /data/uploads
CMD ["sh","-c","python -m alembic upgrade head && if [ \"$DEMO_MODE\" = 1 ]; then python -m nirai.seed; fi && exec uvicorn nirai.main:app --host 0.0.0.0 --port 8000"]
