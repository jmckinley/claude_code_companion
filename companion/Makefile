.PHONY: build build-all test clean install

# Build for current platform
build:
	@echo "🔨 Building companion for current platform..."
	go build -o bin/companion ./cmd/companion
	go build -o bin/shim ./cmd/shim
	@echo "✅ Build complete: bin/companion, bin/shim"

# Build for all platforms
build-all: build-darwin build-linux build-windows
	@echo "✅ All platform builds complete"

build-darwin:
	@echo "🍎 Building for macOS (darwin)..."
	GOOS=darwin GOARCH=amd64 go build -o bin/companion-darwin-amd64 ./cmd/companion
	GOOS=darwin GOARCH=arm64 go build -o bin/companion-darwin-arm64 ./cmd/companion
	GOOS=darwin GOARCH=amd64 go build -o bin/shim-darwin-amd64 ./cmd/shim
	GOOS=darwin GOARCH=arm64 go build -o bin/shim-darwin-arm64 ./cmd/shim

build-linux:
	@echo "🐧 Building for Linux..."
	GOOS=linux GOARCH=amd64 go build -o bin/companion-linux-amd64 ./cmd/companion
	GOOS=linux GOARCH=arm64 go build -o bin/companion-linux-arm64 ./cmd/companion
	GOOS=linux GOARCH=amd64 go build -o bin/shim-linux-amd64 ./cmd/shim
	GOOS=linux GOARCH=arm64 go build -o bin/shim-linux-arm64 ./cmd/shim

build-windows:
	@echo "🪟 Building for Windows..."
	GOOS=windows GOARCH=amd64 go build -o bin/companion-windows-amd64.exe ./cmd/companion
	GOOS=windows GOARCH=amd64 go build -o bin/shim-windows-amd64.exe ./cmd/shim

# Testing
test:
	@echo "🧪 Running tests..."
	go test -v -race -coverprofile=coverage.out ./...
	go tool cover -html=coverage.out -o coverage.html
	@echo "✅ Tests complete. Coverage report: coverage.html"

test-verbose:
	go test -v -race -coverprofile=coverage.out ./... -count=1

# Linting
lint:
	@echo "🔍 Running linters..."
	golangci-lint run ./...

# Formatting
fmt:
	@echo "✨ Formatting code..."
	go fmt ./...
	goimports -w .

# Install dependencies
install:
	@echo "📦 Installing dependencies..."
	go mod download
	go mod tidy

# Clean build artifacts
clean:
	@echo "🧹 Cleaning..."
	rm -rf bin/
	rm -f coverage.out coverage.html
	@echo "✅ Clean complete"

# Development
dev:
	@echo "🚀 Starting companion in dev mode..."
	go run ./cmd/companion --dev --log-level=debug

# Install locally (for testing)
install-local: build
	@echo "📦 Installing to /usr/local/bin..."
	sudo cp bin/companion /usr/local/bin/
	sudo cp bin/shim /usr/local/bin/claude-code-shim
	@echo "✅ Installed"
