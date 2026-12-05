FROM node:22-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY workers/worker.mjs .
USER node
CMD ["node","worker.mjs"]
