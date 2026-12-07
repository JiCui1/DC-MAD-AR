# Reflect AR: common tasks. Run `make help` for the list.
#
# Settings come from the environment; a local .env file (see .env.example) is
# loaded automatically if present.

-include .env
export

FRONTEND := frontend
BACKEND  := backend
WEB_DIST := $(BACKEND)/internal/web/dist

.PHONY: help setup dev dev-api dev-web test test-go test-web e2e lint fmt build run clean provision deploy

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

setup: ## Install dependencies
	cd $(BACKEND) && go mod download
	cd $(FRONTEND) && pnpm install --frozen-lockfile

dev: ## Run API (:8080) and Vite (:5173) together; open http://localhost:5173
	@trap 'kill 0' INT TERM EXIT; \
	$(MAKE) --no-print-directory dev-api & \
	$(MAKE) --no-print-directory dev-web & \
	wait

dev-api: ## Run only the Go API (relative paths like data/ resolve from the repo root)
	cd $(BACKEND) && go build -o ../bin/reflect-dev ./cmd/server
	./bin/reflect-dev

dev-web: ## Run only the Vite dev server
	cd $(FRONTEND) && pnpm dev

test: test-go test-web ## Run all tests

test-go:
	cd $(BACKEND) && go test -race ./...

test-web:
	cd $(FRONTEND) && pnpm test

e2e: build ## Browser end-to-end tests against the production binary (Playwright)
	cd $(FRONTEND) && pnpm exec playwright install chromium && pnpm e2e

lint: ## Check formatting, vet, lint and types
	@cd $(BACKEND) && unformatted=$$(gofmt -l .); if [ -n "$$unformatted" ]; then echo "gofmt needed:"; echo "$$unformatted"; exit 1; fi
	cd $(BACKEND) && go vet ./...
	cd $(FRONTEND) && pnpm lint && pnpm typecheck

fmt: ## Format all code
	cd $(BACKEND) && gofmt -w .
	cd $(FRONTEND) && pnpm fmt

build: ## Build a single production binary at bin/reflect (frontend embedded)
	cd $(FRONTEND) && pnpm build
	find $(WEB_DIST) -mindepth 1 ! -name .gitkeep -delete
	cp -R $(FRONTEND)/dist/. $(WEB_DIST)/
	cd $(BACKEND) && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o ../bin/reflect ./cmd/server

run: build ## Build and run the production binary on :8080
	REFLECT_BASE_URL=$${REFLECT_BASE_URL:-http://localhost:8080} ./bin/reflect

clean: ## Remove build output (keeps ./data)
	rm -rf bin $(FRONTEND)/dist
	find $(WEB_DIST) -mindepth 1 ! -name .gitkeep -delete

provision: ## One-time droplet setup for ar.jiahuacui.com (see DEPLOY.md)
	scripts/provision.sh

deploy: ## Check, build, upload and activate a release (see DEPLOY.md)
	scripts/deploy.sh
