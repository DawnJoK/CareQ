FROM node:25-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY .npmrc /app/.npmrc
COPY common /app/common
COPY bff/package.json /app/bff/package.json
WORKDIR /app/bff
RUN npm install --install-links --omit=dev
COPY bff/src /app/bff/src
ENV NODE_ENV=production
USER app
CMD ["node", "src/index.js"]
