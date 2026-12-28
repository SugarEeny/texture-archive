# mdc-tusd: tusd v2.10.4 fork with the TUS checksum extension (per-chunk SHA-256).
#
# Multi-stage build: compile a fully static (CGO disabled) binary on golang:1.27-alpine,
# then copy it onto a minimal Alpine runtime image.
#
# Build (from repo root or from this directory):
#   docker build -t mdc-tusd:local ./third_party/tusd-mdc
#
# Track B references this via docker-compose with build context ./third_party/tusd-mdc.

FROM golang:1.27-alpine AS builder
WORKDIR /src

# Download modules first so this layer is cached across source-only changes.
COPY go.mod go.sum ./
RUN go mod download

# Copy the source (each top-level dir is a separate layer).
COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY pkg/ ./pkg/

# CGO_ENABLED=0 -> fully static binary with no libc dependency (musl or otherwise),
# so it runs on Alpine or scratch alike.
RUN CGO_ENABLED=0 GOOS=linux go build \
        -ldflags="-s -w -X github.com/tus/tusd/v2/cmd/tusd/cli.VersionName=v2.10.4-mdc-checksum" \
        -o /tusd ./cmd/tusd

# mdc 独自: 組み込んだ Go の部品のライセンス文とソースの場所を集める（見つからない部品があれば止まる）
COPY LICENSE.txt collect-licenses.sh ./
RUN sh collect-licenses.sh /licenses

# ---- runtime ----
FROM alpine:3.24
# Alpine の取得元（例: https://ftp.udx.icscoe.jp/Linux/alpine）。空なら既定の dl-cdn。
# compose が .env の TA_ALPINE_MIRROR を渡す（dl-cdn の IPv4 がとても遅い環境がある）
ARG ALPINE_MIRROR=
RUN if [ -n "$ALPINE_MIRROR" ]; then sed -i -E "s#https?://dl-cdn\.alpinelinux\.org/alpine#${ALPINE_MIRROR}#" /etc/apk/repositories; fi \
    && apk add --no-cache ca-certificates \
    && addgroup -g 1000 tusd \
    && adduser -u 1000 -G tusd -s /bin/sh -D tusd

COPY --from=builder /tusd /usr/local/bin/tusd
# mdc 独自: ライセンス文。Alpine の部品は、入っている版とその版のソースの場所を一覧にする
COPY --from=builder /licenses /usr/share/licenses/tusd
COPY licenses/ /usr/share/licenses/
COPY list-alpine-packages.sh /tmp/
RUN sh /tmp/list-alpine-packages.sh > /usr/share/licenses/alpine-packages.txt && rm /tmp/list-alpine-packages.sh
# mdc 独自: texture-archive と組むときの起動（共有シークレットを待ってから tusd を起動する）
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

USER tusd
# Internal port used by the mdc dev/compose setup (see README). Documentation only.
EXPOSE 1080

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
