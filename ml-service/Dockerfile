FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements-models.txt requirements.txt ./
RUN pip install --no-cache-dir -r requirements-models.txt --extra-index-url https://download.pytorch.org/whl/cpu
COPY main.py ./
COPY src ./src
COPY config ./config
RUN mkdir -p artifacts && useradd -m appuser && chown -R appuser /app
USER appuser
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
