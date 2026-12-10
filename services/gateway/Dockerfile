FROM node:22-alpine
WORKDIR /app/services/gateway
COPY services/gateway/package*.json ./
RUN npm ci --omit=dev
COPY services/gateway/ ./
COPY contracts/ /app/contracts/
EXPOSE 8090
USER node
CMD ["node", "src/index.js"]