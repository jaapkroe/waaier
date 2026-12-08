# One static binary with the web app inside, in an empty image.
FROM docker.io/library/golang:1.27-alpine AS build
ENV CGO_ENABLED=0 GOFLAGS=-buildvcs=false GOTOOLCHAIN=local
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY embed.go ./
COPY server/ server/
COPY web/ web/
RUN go vet ./... && go test ./...
ARG GIT_SHA=dev
RUN go build -trimpath -ldflags "-s -w -X main.version=${GIT_SHA}" -o /out/waaier ./server

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/waaier /waaier
USER 65532:65532
EXPOSE 8111
ENTRYPOINT ["/waaier", "-addr", "0.0.0.0:8111"]
