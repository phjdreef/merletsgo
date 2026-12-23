FROM node:24-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim

LABEL org.opencontainers.image.source="https://github.com/phjdreef/zermelo-rooster"
LABEL org.opencontainers.image.description="MeRoosterLet voor Raspberry Pi"
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3210
CMD ["node", "dist/server/server.js"]
