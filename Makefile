SHA := $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)
UNITS := $(HOME)/.config/containers/systemd

help: ## this list
	@grep -E '^[a-z-]+:.*##' Makefile | sed 's/:.*## /\t/'

dev: ## run from source on http://localhost:8111
	go run ./server -web web

test: ## the Go and JS tests
	go vet ./... && go test ./...
	node --test test/*.test.mjs

ui: ## the browser checks (npm i --no-save playwright first)
	node test/ui/group.mjs
	node test/ui/trainer.mjs
	node test/ui/more.mjs
	node test/ui/results.mjs
	node test/ui/audit.mjs
	THEME=light node test/ui/audit.mjs
	THEME=retro node test/ui/audit.mjs

ios: ## the iPhone app's Xcode project, on a Mac with XcodeGen (docs/ios.md)
	cd ios && APP_BUILD=$${APP_BUILD:-1} xcodegen

# --pull=newer: a Go fix published under the same tag reaches the next build.
image: ## build localhost/waaier:current
	podman build --pull=newer --build-arg GIT_SHA=$(SHA) -t localhost/waaier:$(SHA) -t localhost/waaier:current .

# Turns on the unit's Secret= line of each podman secret that exists.
install: image ## build, install the unit and start it
	mkdir -p $(UNITS) && cp deploy/waaier.container $(UNITS)/
	for s in $$(sed -n 's/^#Secret=\([^,]*\),.*/\1/p' deploy/waaier.container); do \
		! podman secret exists $$s || sed -i "s/^#Secret=$$s,/Secret=$$s,/" $(UNITS)/waaier.container; \
	done
	[ -f $(HOME)/.config/waaier.env ] || install -m 600 deploy/waaier.env.example $(HOME)/.config/waaier.env
	systemctl --user daemon-reload && systemctl --user restart waaier

deploy: image ## build and restart
	systemctl --user restart waaier

.PHONY: help dev test ui ios image install deploy
