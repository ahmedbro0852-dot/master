FROM node:22-alpine

WORKDIR /app

COPY whatsapp-worker/package*.json ./whatsapp-worker/
RUN cd whatsapp-worker && npm ci --omit=dev

COPY lib ./lib
COPY catalog.js product-features.js payment-assets.js warranty.html social-links.js common-problems.js store-faq.js ./
COPY whatsapp-worker/index.js whatsapp-worker/operations.cjs whatsapp-worker/vision.cjs whatsapp-worker/vision-sample.jpg ./whatsapp-worker/

ENV NODE_ENV=production
ENV PORT=3001
ENV BAILEYS_AUTH_DIR=/data/baileys-auth

EXPOSE 3001

CMD ["node", "whatsapp-worker/index.js"]
