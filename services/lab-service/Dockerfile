FROM node:20-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY .npmrc /app/.npmrc
COPY common /app/common
COPY lab-service/package.json /app/lab-service/package.json
WORKDIR /app/lab-service
RUN npm install --install-links --omit=dev
COPY lab-service/src /app/lab-service/src
ENV NODE_ENV=production
USER app
CMD ["node", "src/index.js"]
