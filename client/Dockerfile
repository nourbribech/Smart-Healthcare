# Stage 1: build the React app into plain static files (HTML/JS/CSS)
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Baked in at BUILD time: the gateway address as seen from the user's BROWSER
ARG VITE_API_URL=http://localhost:8090
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Stage 2: only the built files, served by nginx (a small web server). No Node, no node_modules.
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80