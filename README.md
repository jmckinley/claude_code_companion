# Claude Code Companion Pro

> Transform Claude Code into a fully remote, collaborative, AI-powered development environment accessible from any device.

## 🚀 Quick Start (Automated Deployment)

**Deploy everything in under 10 minutes with minimal manual work:**

```bash
# 1. One-time setup (collect credentials)
make setup

# 2. Deploy everything (fully automated)
make deploy-all
```

That's it! See [QUICKSTART.md](QUICKSTART.md) for detailed instructions.

### Development Mode

```bash
# Install dependencies
make install

# Start development (all services)
make dev

# Run tests
make test

# Build for production
make build
```

## Architecture

```
┌─────────────┐     WSS/HTTPS     ┌──────────────────┐
│   Devices   │ ◄───────────────► │ Relay (CF Worker)│
│ Web/iOS/CLI │                    │  + Durable Objects│
└─────────────┘                    └────────┬─────────┘
                                           │
                                  Outbound WSS (reverse)
                                           │
                                    ┌──────▼──────┐
                                    │  Companion  │
                                    │  (Go daemon)│
                                    └──────┬──────┘
                                           │
                                    ┌──────▼──────┐
                                    │ Claude Code │
                                    └─────────────┘
```

## Project Structure

```
.
├── companion/          # Go daemon (runs on dev machine)
│   ├── cmd/           # Binaries
│   ├── internal/      # Private packages
│   └── pkg/           # Public packages
├── relay/             # Cloudflare Worker + DO (control plane)
│   ├── src/           # TypeScript source
│   └── migrations/    # D1 migrations
├── web/               # React PWA (user interface)
│   ├── src/           # React components
│   └── public/        # Static assets
├── docs/              # Documentation
│   ├── adr/           # Architecture Decision Records
│   └── api/           # API documentation
└── scripts/           # Build/deploy scripts
```

## Features

### Core (MVP)
- ✅ Secure remote terminal access (outbound-only WebSocket)
- ✅ Multi-device support (desktop + mobile PWA)
- ✅ Real-time cost tracking
- ✅ Smart alerts (completion, errors, questions)
- ✅ File uploads with iOS Files integration

### Pro ($29/mo)
- 🚧 AI cost optimization
- 🚧 Session replay & time-travel debugging
- 🚧 Smart context management
- 🚧 Git integration & pre-commit hooks
- 🚧 Voice commands (mobile)
- 🚧 Collaborative sessions

### Team ($49/user/mo)
- 🚧 RBAC & team workspaces
- 🚧 SSO integration
- 🚧 Team analytics dashboard
- 🚧 Custom integrations (Jira, Slack, etc.)

## Development

### Prerequisites
- Go 1.21+
- Node.js 20+
- Wrangler CLI (for Cloudflare)
- Claude Code installed

### Environment Setup

```bash
# Copy environment templates
cp relay/.env.example relay/.env
cp web/.env.example web/.env
cp companion/.env.example companion/.env

# Add your secrets (see docs/setup.md)
```

### Running Locally

```bash
# Terminal 1: Relay (Cloudflare Worker emulator)
cd relay && npm run dev

# Terminal 2: Web PWA
cd web && npm run dev

# Terminal 3: Companion daemon
cd companion && go run cmd/companion/main.go --dev
```

## Testing

```bash
# Run all tests
make test

# Test specific component
make test-companion
make test-relay
make test-web

# E2E tests
make test-e2e
```

## Deployment

```bash
# Deploy relay to Cloudflare
cd relay && npm run deploy

# Build web for production
cd web && npm run build

# Build companion binaries
cd companion && make build-all
```

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Security Model](docs/security.md)
- [API Reference](docs/api/README.md)
- [Mobile Guide](docs/mobile-guide.md)
- [Cost Optimization Tips](docs/cost-optimization.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## License

Proprietary - See [LICENSE](LICENSE)

## Support

- Documentation: https://docs.claudecompanion.com
- Issues: https://github.com/yourorg/claude-companion/issues
- Email: support@claudecompanion.com
