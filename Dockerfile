FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci --no-audit
COPY . .
RUN npm run build
USER node
CMD ["npm","start"]
