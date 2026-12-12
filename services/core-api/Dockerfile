FROM node:20-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY .npmrc /app/.npmrc
COPY common /app/common
COPY core-api/package.json /app/core-api/package.json
WORKDIR /app/core-api
RUN npm install --install-links --omit=dev
COPY core-api/src /app/core-api/src
ENV NODE_ENV=production
USER app
CMD ["node", "src/index.js"]
