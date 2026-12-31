# ==============================================================================
# TextureArchive Dockerfile
# ==============================================================================

# State 0: development
FROM node:24-alpine AS development
# development

WORKDIR /app

# better-sqlite3 ネイティブビルド: python3 / make / g++
# poppler-utils: PDF サポート（pdftoppm / pdfinfo / pdfimages）
# ffmpeg: 動画トランスコード（同梱 ffmpeg-static は glibc ビルドで Alpine musl では動かない）
# Alpine の取得元（例: https://ftp.udx.icscoe.jp/Linux/alpine）。空なら既定の dl-cdn。Docker のビルドは
# IPv4 しか使わず、環境によっては dl-cdn の IPv4 がとても遅い（NAS で約 35KB/s）。compose が .env の
# TA_ALPINE_MIRROR を渡す（docs/deploy-truenas.md）
ARG ALPINE_MIRROR=
RUN if [ -n "$ALPINE_MIRROR" ]; then sed -i -E "s#https?://dl-cdn\.alpinelinux\.org/alpine#${ALPINE_MIRROR}#" /etc/apk/repositories; fi \
    && apk add --no-cache python3 make g++ poppler-utils ffmpeg

# 動画は Alpine の system ffmpeg/ffprobe を使う（musl 非対応の同梱バイナリを上書き）
ENV FFMPEG_PATH=/usr/bin/ffmpeg
ENV FFPROBE_PATH=/usr/bin/ffprobe

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source files
COPY . .

# Generate Prisma client
RUN npx prisma generate

# ==============================================================================
# Stage 1: Build
FROM development AS builder

# 画面（設定 → このアプリについて）に出す版とコミット。ビルドには .git が渡らないので引数で受ける。
# 空なら「開発版」と出る（docker-publish.yml が渡す）
ARG APP_VERSION=
ARG APP_COMMIT=

# Build frontend and server
# npm の ffmpeg / ffprobe（GPL の実行ファイル）は手元の開発用で、イメージでは Alpine のものを使う。
# 使わないまま配らないよう、runner へ渡す前に外す（無いときの動きは server/helpers/video/binaryPaths.ts）
RUN npm run build && rm -rf node_modules/ffmpeg-static node_modules/@ffprobe-installer

# ==============================================================================
# Stage 2: Production
FROM node:24-alpine AS runner

# better-sqlite3 実行時依存 / poppler-utils: PDF / ffmpeg: 動画トランスコード
# chromaprint: 音声の重複検出（/usr/bin/fpcalc を同梱。本体は 12KB 程度）
# mesa-va-gallium: AMD の GPU で動画を変換する VAAPI のドライバ（radeonsi）。LLVM が付いてきて
#   約 170MB 増えるが、GPU を渡さない環境では使われないだけなので常に入れる（docker-compose.gpu.yml）
# intel-media-driver / libva-intel-driver: Intel の GPU の VAAPI のドライバ（iHD = Broadwell 以降、
#   i965 = それより前。合わせて約 50MB）。x86_64 にしか無いので arm64（Mac）では入れない
# Alpine の取得元（上の development と同じ）
ARG ALPINE_MIRROR=
RUN if [ -n "$ALPINE_MIRROR" ]; then sed -i -E "s#https?://dl-cdn\.alpinelinux\.org/alpine#${ALPINE_MIRROR}#" /etc/apk/repositories; fi \
    && apk add --no-cache poppler-utils ffmpeg chromaprint mesa-va-gallium \
    && if [ "$(apk --print-arch)" = x86_64 ]; then apk add --no-cache intel-media-driver libva-intel-driver; fi

WORKDIR /app

# Copy built assets from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./
COPY --from=builder /app/package.json ./

# ライセンスの全文と、入っている Alpine の部品の版・ソースの場所（THIRD_PARTY_NOTICES.md から案内）
COPY LICENSE /usr/share/licenses/texture-archive/LICENSE
COPY scripts/licenses/texts/ /usr/share/licenses/
COPY third_party/tusd-mdc/list-alpine-packages.sh /tmp/
RUN sh /tmp/list-alpine-packages.sh > /usr/share/licenses/alpine-packages.txt && rm /tmp/list-alpine-packages.sh

# Create data directory for SQLite and dashboards
# 持ち主は compose の既定ユーザー（TrueNAS の apps = 568）。空の named volume を初めて繋ぐと Docker は
# ここの持ち主を volume へ写すので、root のままだと 568 で動くアプリが DB を作れない（bind mount は無関係）
RUN mkdir -p /app/data && chown 568:568 /app/data

# Environment variables (can be overridden at runtime)
ENV NODE_ENV=production
ENV PORT=7842
ENV DATA_DIR=/app/data
ENV DATABASE_URL=file:/app/data/texture-archive.db
# 「NAS のフォルダから取り込む」の移行元。つながなければ、その画面につなぎ方を出すだけ
ENV IMPORT_DIR=/import
# 標準（TUS）アップロードの中継先。compose のサービス名 tusd（TrueNAS の画面に貼る YAML でも同じ名前にする）
ENV TUSD_URL=http://tusd:1080
# 動画は system ffmpeg/ffprobe を使う（musl 非対応の同梱バイナリを上書き）
ENV FFMPEG_PATH=/usr/bin/ffmpeg
ENV FFPROBE_PATH=/usr/bin/ffprobe
# 音声の指紋。無ければ音声の重複検出だけ静かに無効化される
ENV FPCALC_PATH=/usr/bin/fpcalc
# 画像の指紋計算（sharp のデコード）は libuv のスレッドプールを使う。既定の 4 だと
# 並列を上げても実測 x3.6 で頭打ちになり、10 で x6.0 まで伸びる（計測: M1 Max / 10コア）
ENV UV_THREADPOOL_SIZE=10

# Expose the application port
EXPOSE 7842

# Health check（ログイン不要の死活確認の口。ほかの /api はログインが要り 401 で常に失敗する）
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:${PORT}/api/health || exit 1

# Start command: run migrations then start server
#
# シード工程は持たない。`prisma db seed` は prisma.config.ts の設定により
# prisma/seed.ts（開発用のテストデータ）を実行してしまい、本番にサンプル作品が入るうえ、
# seed.ts が作る placeholder の admin で users が1件になって初回セットアップトークンが
# 発行されなくなる（= /setup へ到達できない）。
# 必要なマスタデータはサーバー起動時の runMasterDataBootstrap が初回のみ投入する。
# 動かすユーザーは compose の user で決める（既定は TrueNAS の apps = 568）。ホームの無い uid でも
# 動くよう npx（~/.npm にキャッシュを作る）を通さず prisma を直接呼ぶ
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/server/server/index.js"]
