FROM node:22-alpine
WORKDIR /app/services/rest-portal
COPY services/rest-portal/package*.json ./
RUN npm ci --omit=dev
COPY services/rest-portal ./
COPY contracts/ /app/contracts/
EXPOSE 8002
USER node
CMD ["node", "src/index.js"]