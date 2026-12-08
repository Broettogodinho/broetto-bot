FROM node:22-bookworm-slim

# ffmpeg (figurinhas de vídeo, áudio), python + yt-dlp (downloads), fontes (textos nas figurinhas)
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg python3 python3-pip fonts-dejavu fonts-liberation fontconfig ca-certificates \
    && pip3 install --break-system-packages --no-cache-dir yt-dlp \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .

# sessões do WhatsApp e banco ficam em volumes para não se perderem ao atualizar
VOLUME ["/app/sessoes", "/app/data"]
ENV TZ=America/Sao_Paulo
CMD ["node", "--env-file-if-exists=.env", "src/index.js"]
