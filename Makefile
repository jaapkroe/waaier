SHA := $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)
UNITS := $(HOME)/.config/containers/systemd
# For make worlds: the routes to bake, all of web/routes.json unless given,
# and where the bake keeps what it fetched (routes/README.md).
IDS ?= $(shell node -p "require('./web/routes.json').map(r => r.id).join(' ')")
ROUTES_DATA ?= $(CURDIR)/routes/data

help: ## this list
	@grep -E '^[a-z-]+:.*##' Makefile | sed 's/:.*## /\t/'

dev: ## run from source on http://localhost:8111
	go run ./server -web web

test: ## the Go and JS tests
	go vet ./... && go test ./...
	node --test test/*.test.mjs

ui: ## the browser checks (npm i --no-save playwright first)
	node test/ui/group.mjs
	node test/ui/club.mjs
	node test/ui/trainer.mjs
	node test/ui/more.mjs
	node test/ui/worlds.mjs
	node test/ui/results.mjs
	node test/ui/wide.mjs
	node test/ui/sky.mjs
	node test/ui/audit.mjs

# Baked in a container with Python and the bake's packages (routes/Containerfile),
# the checkout mounted.
worlds: ## the 3D worlds of our routes in web/worlds/, not in git: some 45 minutes (IDS="alpe ballon" for some)
	podman build -q -t localhost/waaier-bake - < routes/Containerfile
	mkdir -p $(ROUTES_DATA)
	podman run --rm -v $(CURDIR):/src:z -v $(ROUTES_DATA):/data:z -e ROUTES_DATA=/data -w /src localhost/waaier-bake \
	  sh -c 'for id in $(IDS); do python routes/bake.py $$id && python routes/pack.py $$id || exit 1; done'

views: ## the worlds at fixed spots of every route, against the pictures approved before (test/ui/views.mjs)
	node test/ui/views.mjs

ios: ## the iPhone app's Xcode project, on a Mac with XcodeGen (docs/ios.md)
	cd ios && APP_BUILD=$${APP_BUILD:-1} xcodegen

# --pull=newer: a Go fix published under the same tag reaches the next build.
image: ## build localhost/waaier:current, with the worlds of make worlds
	@ls web/worlds/*.bin >/dev/null 2>&1 || { echo 'web/worlds/ has no worlds: make worlds first'; exit 1; }
	podman build --pull=newer --build-arg GIT_SHA=$(SHA) -t localhost/waaier:$(SHA) -t localhost/waaier:current .

# The unit, on every install and deploy: an older one may lack what the new
# binary needs (TRUSTED_PROXIES). Changes of your own go in a drop-in
# (README). Turns on the Secret= line of each podman secret that exists.
unit:
	mkdir -p $(UNITS) && cp deploy/waaier.container $(UNITS)/
	for s in $$(sed -n 's/^#Secret=\([^,]*\),.*/\1/p' deploy/waaier.container); do \
		! podman secret exists $$s || sed -i "s/^#Secret=$$s,/Secret=$$s,/" $(UNITS)/waaier.container; \
	done
	systemctl --user daemon-reload

install: image unit ## build, install the unit and start it
	[ -f $(HOME)/.config/waaier.env ] || install -m 600 deploy/waaier.env.example $(HOME)/.config/waaier.env
	systemctl --user restart waaier

deploy: image unit ## build, renew the unit and restart
	systemctl --user restart waaier

.PHONY: help dev test ui worlds views ios image unit install deploy
