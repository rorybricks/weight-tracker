FROM docker.io/library/python:3.13-alpine
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN apk upgrade --no-cache && apk add --no-cache tzdata \
    && pip install --no-cache-dir -r requirements.txt \
    && python -m pip uninstall -y pip \
    && addgroup -S -g 10001 tracker \
    && adduser -S -D -H -u 10001 -G tracker tracker \
    && mkdir -p /data /backups && chown 10001:10001 /data /backups && chmod 0700 /backups
COPY app.py backup.py restore.py maintenance.py gunicorn.conf.py .
COPY tracker/ ./tracker/
COPY static/ ./static/
# Restrictive checkout permissions must not hide nested assets from the runtime user.
RUN chmod -R a+rX /app/static /app/tracker
USER 10001:10001
ARG BUILD_COMMIT
ARG BUILD_DATE
ENV TRACKER_COMMIT=$BUILD_COMMIT TRACKER_BUILD_DATE=$BUILD_DATE
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8080/health', timeout=3).close()"]
VOLUME ["/data", "/backups"]
CMD ["gunicorn", "--config", "/app/gunicorn.conf.py", "--bind", "0.0.0.0:8080", "--workers", "2", "--threads", "2", "app:create_app()"]
