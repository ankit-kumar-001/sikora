FROM node:24-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/
RUN npm ci --omit=dev --prefix backend

COPY skill-matching-fastapi/requirements.txt ./skill-matching-fastapi/
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r skill-matching-fastapi/requirements.txt

COPY --chown=node:node backend/ ./backend/
COPY --chown=node:node skill-matching-fastapi/ ./skill-matching-fastapi/
COPY --chown=node:node sikora-frontend/ ./sikora-frontend/
COPY --chown=node:node run.py ./

ENV PATH="/opt/venv/bin:$PATH"
ENV NODE_ENV=production
ENV PYTHONDONTWRITEBYTECODE=1

USER node
EXPOSE 4000

CMD ["python3", "run.py"]
