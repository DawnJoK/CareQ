FROM node:20-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY .npmrc /app/.npmrc
COPY common /app/common
COPY stream-processor/package.json /app/stream-processor/package.json
WORKDIR /app/stream-processor
RUN npm install --install-links --omit=dev
COPY stream-processor/src /app/stream-processor/src
ENV NODE_ENV=production
USER app
CMD ["node", "src/index.js"]
