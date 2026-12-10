FROM node:22-alpine
WORKDIR /app/services/sensor-sim
COPY services/sensor-sim/package*.json ./
RUN npm ci --omit=dev
COPY services/sensor-sim/ ./
COPY contracts/ /app/contracts/
USER node
CMD ["node", "src/index.js"]