FROM python:3.11-slim
WORKDIR /app
COPY ml/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY ml/src ./src
COPY ml/models/crop_model.joblib ./models/crop_model.joblib
EXPOSE 8000 10000
CMD ["sh", "-c", "exec uvicorn src.app:app --host 0.0.0.0 --port ${PORT:-8000}"]
