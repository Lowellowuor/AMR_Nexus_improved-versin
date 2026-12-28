FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    AMR_ENV=production \
    AMR_BACKEND_HOST=0.0.0.0 \
    AMR_BACKEND_PORT=8001 \
    AMR_DB_PATH=/var/lib/amr-nexus/amr_nexus.db \
    AMR_BACKUP_DIR=/var/lib/amr-nexus/backups

WORKDIR /app

ARG INSTALL_POSTGRES=false

COPY backend ./backend

RUN if [ "$INSTALL_POSTGRES" = "true" ]; then \
      pip install --no-cache-dir -r backend/requirements-postgres.txt; \
    fi && \
    mkdir -p /var/lib/amr-nexus/backups && \
    adduser --disabled-password --gecos "" amruser && \
    chown -R amruser:amruser /app /var/lib/amr-nexus

USER amruser

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/ready', timeout=3)" || exit 1

CMD ["python3", "-m", "backend.main"]
