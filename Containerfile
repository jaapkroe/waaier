# One static binary with the web app inside, in an otherwise empty image;
# with Node and the bake's code (routes/bake.mjs and what it imports, in
# /bake), for the 3D worlds of riders' own routes (docs/server.md, "Worlds
# of one's own"): of Node's Alpine image only its binary and the C and C++
# libraries it runs on.
FROM docker.io/library/golang:1.27-alpine AS build
ENV CGO_ENABLED=0 GOFLAGS=-buildvcs=false GOTOOLCHAIN=local
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY embed.go ./
COPY server/ server/
COPY app/version.txt app/
COPY web/ web/
RUN go vet ./... && go test ./...
ARG GIT_SHA=dev
RUN go build -trimpath -ldflags "-s -w -X main.version=${GIT_SHA}" -o /out/waaier ./server
RUN mkdir -p /out/cache /out/clubs && chown 65532:65532 /out/cache /out/clubs

FROM docker.io/library/node:22-alpine AS node

FROM scratch
LABEL org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0" org.opencontainers.image.source="https://github.com/jaapkroe/waaier"
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=node /lib/ld-musl-*.so.1 /lib/libc.musl-*.so.1 /lib/
COPY --from=node /usr/lib/libstdc++.so.6* /usr/lib/libgcc_s.so.1 /usr/lib/
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY routes/bake.mjs routes/worlds.mjs /bake/routes/
COPY web/js/engine/ /bake/web/js/engine/
COPY web/vendor/ /bake/web/vendor/
# Node runs here, with all the bake imports: else the build stops.
RUN ["/usr/local/bin/node", "-e", "import('/bake/routes/bake.mjs')"]
COPY --from=build /out/waaier /waaier
# The map's tiles and the worlds, and the clubs, each kept in a volume there (deploy/): the server's user's own.
COPY --from=build --chown=65532:65532 /out/cache /cache
COPY --from=build --chown=65532:65532 /out/clubs /clubs
ENV TILE_DIR=/cache BAKE_DIR=/bake BAKE_NODE=/usr/local/bin/node
USER 65532:65532
EXPOSE 8111
ENTRYPOINT ["/waaier", "-addr", "0.0.0.0:8111"]
