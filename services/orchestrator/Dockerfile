FROM node:22-alpine
WORKDIR /app/services/orchestrator
COPY services/orchestrator/package*.json ./
RUN npm ci --omit=dev
COPY services/orchestrator/ ./
COPY contracts/ /app/contracts/
EXPOSE 8004
USER node
CMD ["node", "src/index.js"]