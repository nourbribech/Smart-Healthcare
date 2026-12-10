FROM node:22-alpine

WORKDIR /app/services/soap-ehr
 #working directory inside the container for all subsequent commands.

COPY services/soap-ehr/package*.json ./
RUN npm ci --omit=dev

COPY services/soap-ehr/ ./
COPY contracts/ /app/contracts/

EXPOSE 8001 

USER node 
CMD [ "node" , "src/index.js"]
