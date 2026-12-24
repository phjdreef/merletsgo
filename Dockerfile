FROM node:24-bookworm-slim AS build

ARG APP_BUILD
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
RUN APP_BUILD="$APP_BUILD" npm run build

FROM node:24-bookworm-slim

ARG APP_BUILD
LABEL org.opencontainers.image.source="https://github.com/phjdreef/zermelo-rooster"
LABEL org.opencontainers.image.description="MeRoosterLet voor Raspberry Pi"
ENV NODE_ENV=production
ENV APP_BUILD=$APP_BUILD
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3210
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3210/').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"
CMD ["node", "dist/server/server.js"]
