FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# The build context is the repo root (see docker-compose.yml).
COPY server/package.json ./
RUN npm install --omit=dev

COPY server/src ./src

# Java test cases, shared with the app (src/shared/java-problems.json in the repo).
COPY src/shared/java-problems.json ./src/java-problems.json

EXPOSE 18080
USER node

CMD ["node", "src/index.js"]
