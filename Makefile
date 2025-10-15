.PHONY: help install dev build test clean deploy setup

# Default target
help:
	@echo "Claude Code Companion Pro - Build Commands"
	@echo ""
	@echo "🚀 Quick Start (Automated):"
	@echo "  make setup            One-time setup wizard (collect credentials)"
	@echo "  make deploy-all       Deploy everything automatically"
	@echo ""
	@echo "📦 Setup:"
	@echo "  make install          Install all dependencies"
	@echo "  make setup-env        Copy environment templates (manual)"
	@echo ""
	@echo "💻 Development:"
	@echo "  make dev              Start all services (relay + web + companion)"
	@echo "  make dev-relay        Start relay only"
	@echo "  make dev-web          Start web only"
	@echo "  make dev-companion    Start companion only"
	@echo ""
	@echo "🧪 Testing:"
	@echo "  make test             Run all tests"
	@echo "  make test-companion   Test Go companion"
	@echo "  make test-relay       Test TypeScript relay"
	@echo "  make test-web         Test React web"
	@echo "  make test-e2e         Run end-to-end tests (requires deployment)"
	@echo ""
	@echo "🔨 Building:"
	@echo "  make build            Build all for production"
	@echo "  make build-companion  Build companion binaries"
	@echo "  make build-web        Build web PWA"
	@echo "  make build-installers Build platform installers"
	@echo ""
	@echo "🚀 Deployment:"
	@echo "  make deploy-all       Deploy everything (relay + web + Stripe + tests)"
	@echo "  make deploy-relay     Deploy relay to Cloudflare Workers"
	@echo "  make deploy-web       Deploy web to Cloudflare Pages"
	@echo "  make deploy-stripe    Configure Stripe products/webhooks"
	@echo ""
	@echo "📊 Monitoring:"
	@echo "  make logs             Tail Cloudflare Workers logs"
	@echo "  make status           Check deployment status"
	@echo "  make analytics        View analytics"
	@echo ""
	@echo "🛠️  Utilities:"
	@echo "  make lint             Run all linters"
	@echo "  make fmt              Format all code"
	@echo "  make clean            Clean build artifacts"

# Installation
install: install-companion install-relay install-web
	@echo "✅ All dependencies installed"

install-companion:
	@echo "📦 Installing Go dependencies..."
	cd companion && go mod download

install-relay:
	@echo "📦 Installing Relay dependencies..."
	cd relay && npm install

install-web:
	@echo "📦 Installing Web dependencies..."
	cd web && npm install

setup-env:
	@echo "📝 Setting up environment files..."
	cp -n relay/.env.example relay/.env || true
	cp -n web/.env.example web/.env || true
	cp -n companion/.env.example companion/.env || true
	@echo "✅ Environment files created. Edit them with your secrets."

# Development
dev:
	@echo "🚀 Starting all services..."
	@echo "This will open 3 terminals. Use Ctrl+C to stop."
	@make -j3 dev-relay dev-web dev-companion

dev-relay:
	@echo "🌐 Starting Relay (Cloudflare Worker)..."
	cd relay && npm run dev

dev-web:
	@echo "💻 Starting Web PWA..."
	cd web && npm run dev

dev-companion:
	@echo "🔧 Starting Companion daemon..."
	cd companion && go run cmd/companion/main.go --dev

# Testing
test: test-companion test-relay test-web
	@echo "✅ All tests passed"

test-companion:
	@echo "🧪 Testing Companion..."
	cd companion && go test -v -race -coverprofile=coverage.out ./...
	cd companion && go tool cover -html=coverage.out -o coverage.html

test-relay:
	@echo "🧪 Testing Relay..."
	cd relay && npm run test

test-web:
	@echo "🧪 Testing Web..."
	cd web && npm run test

test-e2e:
	@echo "🧪 Running end-to-end tests..."
	./scripts/test-e2e.sh

# Linting & Formatting
lint: lint-companion lint-relay lint-web

lint-companion:
	@echo "🔍 Linting Go..."
	cd companion && golangci-lint run ./...

lint-relay:
	@echo "🔍 Linting Relay..."
	cd relay && npm run lint

lint-web:
	@echo "🔍 Linting Web..."
	cd web && npm run lint

fmt: fmt-companion fmt-relay fmt-web

fmt-companion:
	@echo "✨ Formatting Go..."
	cd companion && go fmt ./...
	cd companion && goimports -w .

fmt-relay:
	@echo "✨ Formatting Relay..."
	cd relay && npm run format

fmt-web:
	@echo "✨ Formatting Web..."
	cd web && npm run format

# Building
build: build-companion build-web
	@echo "✅ All builds complete"

build-companion:
	@echo "🔨 Building Companion binaries..."
	cd companion && make build-all

build-web:
	@echo "🔨 Building Web PWA..."
	cd web && npm run build

# Automated Setup
setup:
	@echo "🔧 Running setup wizard..."
	./scripts/setup.sh

# Automated Deployment
deploy-all:
	@echo "🚀 Deploying everything..."
	./scripts/deploy.sh all

deploy-relay:
	@echo "🚀 Deploying Relay to Cloudflare..."
	./scripts/deploy.sh relay

deploy-web:
	@echo "🚀 Deploying Web to Cloudflare Pages..."
	./scripts/deploy.sh web

deploy-stripe:
	@echo "💳 Configuring Stripe..."
	./scripts/deploy.sh stripe

deploy-companion:
	@echo "📦 Building companion installers..."
	./scripts/deploy.sh companion

# Clean
clean:
	@echo "🧹 Cleaning build artifacts..."
	rm -rf companion/bin
	rm -rf relay/dist
	rm -rf web/dist
	rm -rf companion/coverage.out companion/coverage.html
	@echo "✅ Clean complete"

# Database migrations
db-migrate:
	@echo "📊 Running D1 migrations..."
	cd relay && npx wrangler d1 migrations apply companion-db

db-reset:
	@echo "⚠️  Resetting D1 database..."
	cd relay && npx wrangler d1 execute companion-db --file=migrations/reset.sql

# Build installers
build-installers:
	@echo "📦 Building platform installers..."
	./scripts/build-installers.sh

# Monitoring
logs:
	@echo "📊 Tailing Cloudflare Workers logs..."
	cd relay && npx wrangler tail

status:
	@echo "📊 Checking deployment status..."
	@if [ -f .deploy-config ]; then \
		source .deploy-config && \
		echo "Relay: $$RELAY_URL" && \
		curl -sf $$RELAY_URL/health && echo " ✓" || echo " ✗"; \
		echo "Web:   $$WEB_URL" && \
		curl -sf $$WEB_URL && echo " ✓" || echo " ✗"; \
	else \
		echo "Not deployed yet. Run 'make setup' first."; \
	fi

analytics:
	@echo "📊 Viewing analytics..."
	cd relay && npx wrangler analytics
