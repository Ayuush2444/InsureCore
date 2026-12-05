FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json openapi.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build
USER node
CMD ["node","dist/server.js"]
