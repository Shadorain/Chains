# Relyk Chains: Python standard library only, so the build downloads nothing
# beyond the base image. Air-gapped? Build with an approved image instead:
#   docker build --build-arg BASE_IMAGE=registry.example.mil/python:3.12 -t relyk-chains:1.0.0 .
ARG BASE_IMAGE=python:3.12-alpine
FROM ${BASE_IMAGE}

WORKDIR /app
COPY server.py ./
COPY static ./static

# PLANNER_* keeps its name from before the rename so existing setups still work.
ENV PLANNER_HOST=0.0.0.0 \
    PLANNER_PORT=8080 \
    PLANNER_DATA=/data \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN mkdir /data && chown 10001:0 /data && chmod 770 /data
VOLUME ["/data"]
EXPOSE 8080
USER 10001

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ['PLANNER_PORT'], timeout=4)"

CMD ["python", "server.py"]
