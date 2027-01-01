SHA := $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)
UNITS := $(HOME)/.config/containers/systemd
# For make worlds: the routes to bake, all of web/routes.json unless given,
# and where the bake keeps what it fetched (routes/README.md).
IDS ?= $(shell node -p "require('./web/routes.json').map(r => r.id).join(' ')")
ROUTES_DATA ?= $(CURDIR)/routes/data

help: ## this list
	@grep -E '^[a-z-]+:.*##' Makefile | sed 's/:.*## /\t/'

dev: ## run from source on http://localhost:8112, beside the deployment on 8111
	go run ./server -addr 127.0.0.1:8112 -web web

test: ## the Go and JS tests
	go vet ./... && go test ./...
	node --test test/*.test.mjs

lint: ## mistakes in the JS that no test need meet (eslint.config.js); asks npm for ESLint
	npx --yes eslint@9.39.1 .

ui: ## the browser checks (npm i --no-save playwright first)
	node test/ui/group.mjs
	node test/ui/start.mjs
	node test/ui/ghost.mjs
	node test/ui/coach.mjs
	node test/ui/safety.mjs
	node test/ui/club.mjs
	node test/ui/trainer.mjs
	node test/ui/more.mjs
	node test/ui/sound.mjs
	node test/ui/worlds.mjs
	node test/ui/results.mjs
	node test/ui/wide.mjs
	node test/ui/routes.mjs
	node test/ui/sky.mjs
	node test/ui/wind.mjs
	node test/ui/app.mjs
	node test/ui/pictures.mjs
	node test/ui/explore.mjs
	node test/ui/place.mjs
	node test/ui/life.mjs
	node test/ui/outfit.mjs
	node test/ui/review.mjs
	node test/ui/audit.mjs

# The map's parts it read are kept in ROUTES_DATA/parts, for the next bake.
worlds: ## the 3D worlds of our routes in web/worlds/, not in git: some 15 minutes (IDS="huez ronde" for some)
	for id in $(IDS); do ROUTES_DATA=$(ROUTES_DATA) node routes/bake.mjs $$id --cache $(ROUTES_DATA)/parts --cache-mb 20000 || exit 1; done

# With a GPU and Python with diffusers (docs/generate.md): PYTHON=~/venv/bin/python for one of its own.
PYTHON ?= python3
skies: ## the 3D world's skies in web/skies/, not in git: with a GPU, some 10 minutes (ONLY=day-fog,evening-rain for some)
	$(PYTHON) generate/skies.py $(if $(ONLY),--only $(ONLY))
textures: ## the pictures of what the 3D world is made of in web/textures/, not in git: with a GPU, some 7 minutes (ONLY=grass,asphalt for some)
	$(PYTHON) generate/textures.py $(if $(ONLY),--only $(ONLY))
photos: ## photos of what roads, walls, roofs and ground are made of in web/photos/, and of most trees' leaves and bark in web/plants/ in place of a model's, not in git: of free scans it downloads, without a GPU, some 2 minutes (ONLY=brick,oak for some)
	$(PYTHON) generate/scans.py $(if $(ONLY),--only $(ONLY))
	$(PYTHON) generate/leaves.py $(if $(ONLY),--only $(ONLY))
plants: ## the pictures of the 3D world's trees and plants in web/plants/, not in git: with a GPU, some 3 minutes (ONLY=broad,grass for some)
	$(PYTHON) generate/plants.py $(if $(ONLY),--only $(ONLY))

riders: ## the bodies of the riders, web/riders/body.bin, from MakeHuman's people in DATA (docs/generate.md): a minute, no GPU
	$(PYTHON) generate/riders.py --data $(DATA)

crowd: ## the people along the road, web/riders/crowd.bin, from the same (docs/generate.md): a minute, no GPU
	$(PYTHON) generate/crowd.py --data $(DATA)

previews: ## the picture of each route in the route choice, web/previews/, from its world: some 40 minutes (IDS="huez ronde" for some)
	node routes/previews.mjs $(IDS)
countries: ## the outlines of the countries on the globe there, web/countries.json, from npm's world-atlas
	mkdir -p build/countries && cd build/countries && echo '{"private":true}' >package.json && npm i --no-save world-atlas@2.0.2 i18n-iso-countries@7.14.0
	node routes/countries.mjs build/countries/node_modules

pictures: ## the pictures of the README, from the app as it is (docs/screenshots/make.mjs)
	node docs/screenshots/make.mjs

views: ## the worlds at fixed spots of every route, against the pictures approved before (test/ui/views.mjs)
	node test/ui/views.mjs

# Each a module with its licence on top, from the package's own source.
vendor: ## web/vendor/ again from npm: Clipper2 (the roads as one surface) and earcut (in triangles)
	rm -rf build/vendor && mkdir -p build/vendor && cd build/vendor && echo '{"private":true}' >package.json \
		&& npm i --no-save @countertype/clipper2-ts@1.5.4 earcut@3.2.5 esbuild@0.25.12
	# Its rectClip keeps the side where a path that passes through the rectangle enters it, as Clipper2's own does: else it loses a corner.
	cd build/vendor && node -e "const fs = require('fs'), f = 'node_modules/@countertype/clipper2-ts/src/RectClip.ts', s = fs.readFileSync(f, 'utf8'), \
		a = 'const ip2 = intersection2Result.point;'; if (!s.includes(a)) process.exit(1); fs.writeFileSync(f, s.replace(a, a + ' loc = intersection2Result.newLocation;'))"
	cd build/vendor && { echo '/* Clipper2, Copyright Angus Johnson 2010-2025 (https://www.angusj.com), in TypeScript by'; \
		echo '   countertype (@countertype/clipper2-ts 1.5.4), with a fix to its rectClip, bundled by make vendor.'; echo; cat node_modules/@countertype/clipper2-ts/LICENSE; echo '*/'; \
		npx esbuild node_modules/@countertype/clipper2-ts/src/index.ts --bundle --format=esm --target=es2022 --log-level=warning; } >$(CURDIR)/web/vendor/clipper2.js
	cd build/vendor && { echo '/* earcut 3.2.5 (https://github.com/mapbox/earcut), bundled by make vendor.'; echo; cat node_modules/earcut/LICENSE; echo '*/'; \
		npx esbuild node_modules/earcut/src/earcut.js --bundle --format=esm --target=es2022 --log-level=warning; } >$(CURDIR)/web/vendor/earcut.js

app: ## the web app as the phone apps have it in them, in build/app/ (docs/apps.md); APP_SERVER_WAAIER=https://... for one with a server
	node app/bundle.mjs

ios: app ## the iPhone app's Xcode project, on a Mac with XcodeGen
	cd ios && APP_VERSION=$$(cat ../app/version.txt) APP_BUILD=$${APP_BUILD:-1} xcodegen

apk: ## the Android app, for Android's SDK and Gradle: android/app/build/outputs/apk/release/ (docs/apps.md)
	node app/bundle.mjs build/android
	gradle -p android assembleRelease

# --pull=newer: a Go fix published under the same tag reaches the next build.
image: ## build localhost/waaier:current, with the worlds of make worlds
	@none=; for f in web/roads/*.json; do id=$$(basename $$f .json); [ -e web/worlds/$$id.bin ] || [ -d web/worlds/$$id ] || none="$$none $$id"; done; \
	[ -z "$$none" ] || { echo "routes without a 3D world; first: make worlds IDS=\"$${none# }\""; exit 1; }
	podman build --pull=newer --build-arg GIT_SHA=$(SHA) -t localhost/waaier:$(SHA) -t localhost/waaier:current .

# The unit, on every install and deploy: an older one may lack what the new
# binary needs (TRUSTED_PROXIES). Changes of your own go in a drop-in
# (docs/hosting.md). Turns on the Secret= line of each podman secret that exists.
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

# The unit with the registry's image, and podman's own timer, which looks for a newer one, every ten minutes instead of
# once a day. Notify=healthy: started is once the server answers; one that never does makes podman go back to the image before,
# which with Pull=newer would fetch the bad one again.
IMAGE ?= ghcr.io/jaapkroe/waaier:main
follow: ## run the image GitHub builds of main, and each newer one by itself (docs/hosting.md, "From GitHub"); podman 5 or newer
	podman pull $(IMAGE) # here, as the unit's start may not take that long
	$(MAKE) unit
	[ -f $(HOME)/.config/waaier.env ] || install -m 600 deploy/waaier.env.example $(HOME)/.config/waaier.env
	sed -i 's|^Image=.*|Image=$(IMAGE)|; s|^Pull=.*|Pull=missing\nAutoUpdate=registry\nNotify=healthy|' $(UNITS)/waaier.container
	mkdir -p $(HOME)/.config/systemd/user/podman-auto-update.timer.d
	printf '[Timer]\nOnCalendar=\nOnCalendar=*:0/10\nRandomizedDelaySec=1m\n' >$(HOME)/.config/systemd/user/podman-auto-update.timer.d/often.conf
	systemctl --user daemon-reload && systemctl --user restart waaier && systemctl --user enable --now podman-auto-update.timer

.PHONY: help dev test lint ui worlds skies textures photos plants riders crowd previews countries pictures views vendor app ios apk image unit install deploy follow
