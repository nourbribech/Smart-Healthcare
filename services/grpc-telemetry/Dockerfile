FROM node:22-alpine
WORKDIR /app/services/grpc-telemetry
COPY services/grpc-telemetry/package*.json ./
RUN npm ci --omit=dev
COPY services/grpc-telemetry/ ./
COPY contracts/ /app/contracts/
EXPOSE 50051
USER node
CMD ["node", "src/index.js"]