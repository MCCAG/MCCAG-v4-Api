FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk ca-certificates && apt-get clean
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY renderer/ renderer/
COPY lib/ lib/
COPY server.js skins.js parameters.js LICENSE ./
ENV HOST=0.0.0.0 PORT=3000 NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "server.js"]
