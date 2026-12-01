FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HF_HOME=/opt/clip-cache \
    HF_HUB_DISABLE_TELEMETRY=1

WORKDIR /srv/clip
COPY requirements.txt ./
RUN pip install --no-cache-dir torch==2.14.1 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt

COPY model.py service.py ./
RUN python -c 'from huggingface_hub import snapshot_download; from model import CHECKPOINT, REVISION; snapshot_download(CHECKPOINT, revision=REVISION, allow_patterns=["*.json", "merges.txt", "pytorch_model.bin"])'

ENV HF_HUB_OFFLINE=1
USER 65532:65532
EXPOSE 8080
CMD ["python", "service.py"]
