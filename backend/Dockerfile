# Debian, not Alpine: the assistant's search model runs on onnxruntime, which has no Alpine (musl) build.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
# The processor build is enough; this skips a large graphics-card download.
ENV ONNXRUNTIME_NODE_INSTALL=skip ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node src ./src
COPY --chown=node:node scripts/fetchModel.mjs ./scripts/fetchModel.mjs
RUN mkdir -p .cache && chown node:node /app .cache
USER node
# Put the search model (about 23 MB) in the image, so a server that wakes from sleep does not download it again.
# If the download fails, the image still works: the model is fetched later, or keyword search is used.
RUN node scripts/fetchModel.mjs || true
EXPOSE 5000
CMD ["node", "src/server.js"]
