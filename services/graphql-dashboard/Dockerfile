FROM node:22-alpine
WORKDIR /app/services/graphql-dashboard
COPY services/graphql-dashboard/package*.json ./
RUN npm ci --omit=dev
COPY services/graphql-dashboard/ ./
COPY contracts/ /app/contracts
EXPOSE 8003
USER node
CMD ["node", "src/index.js"]