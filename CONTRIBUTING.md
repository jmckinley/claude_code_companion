# Contributing to Claude Code Companion Pro

Thank you for your interest in contributing! This document provides guidelines for contributing to the project.

## Development Setup

See [docs/setup.md](docs/setup.md) for complete setup instructions.

## Code Style

### Go (Companion)
- Follow standard Go conventions
- Use `gofmt` and `goimports`
- Run `golangci-lint` before committing
- Write tests for all public functions
- Target 80%+ code coverage

### TypeScript (Relay & Web)
- Use TypeScript strict mode
- Follow ESLint rules (see `.eslintrc`)
- Use Prettier for formatting
- Prefer functional components (React)
- Write unit tests with Vitest

### General Principles
- **No TODOs** - Complete implementations only
- **Test first** - Write tests before code when possible
- **Small commits** - Atomic, focused changes
- **Clear messages** - Descriptive commit messages
- **Document complex logic** - Inline comments for "why", not "what"

## Testing Requirements

### Before Submitting PR
```bash
# Run all tests
make test

# Run linters
make lint

# Format code
make fmt

# Build successfully
make build
```

### Test Coverage
- New code must have ≥80% test coverage
- Critical paths (auth, billing, PTY) must have ≥95%
- E2E tests for user-facing features

## Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): short description

Longer description if needed.

Fixes #123
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Formatting, missing semicolons, etc.
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `perf`: Performance improvement
- `test`: Adding or updating tests
- `chore`: Maintenance tasks, dependency updates

**Examples:**
```
feat(relay): add session replay functionality

Implements time-travel debugging by recording all session events
to R2 with timestamp indexing.

Closes #42

---

fix(companion): prevent crash on PTY disconnect

Handle SIGPIPE gracefully when Claude Code process exits unexpectedly.

Fixes #89

---

docs(api): update WebSocket message protocol

Add examples for new alert types (cost warnings, optimization tips).
```

## Pull Request Process

1. **Create feature branch** from `develop`
   ```bash
   git checkout -b feat/your-feature-name develop
   ```

2. **Make changes** following code style guidelines

3. **Write tests** ensuring coverage requirements

4. **Update docs** if adding/changing user-facing features

5. **Test locally**
   ```bash
   make test
   make lint
   ```

6. **Commit changes** with conventional commit messages

7. **Push branch** and create PR against `develop`
   ```bash
   git push origin feat/your-feature-name
   ```

8. **Fill out PR template** completely

9. **Wait for CI** - All checks must pass

10. **Address review comments** promptly

11. **Squash and merge** once approved

## PR Template

```markdown
## Description
Brief description of what this PR does.

## Type of Change
- [ ] Bug fix (non-breaking)
- [ ] New feature (non-breaking)
- [ ] Breaking change
- [ ] Documentation update

## Testing
- [ ] All tests pass locally
- [ ] Added new tests for changes
- [ ] Tested manually in dev environment
- [ ] E2E tests pass (if applicable)

## Checklist
- [ ] Code follows style guidelines
- [ ] Self-review completed
- [ ] Comments added for complex logic
- [ ] Documentation updated
- [ ] No new warnings
- [ ] Coverage meets requirements

## Screenshots (if applicable)
[Add screenshots for UI changes]

## Related Issues
Closes #issue_number
```

## Branch Strategy

- `main` - Production-ready code (protected)
- `develop` - Integration branch for next release
- `feat/*` - Feature branches
- `fix/*` - Bug fix branches
- `docs/*` - Documentation branches

## Release Process

1. Create release branch from `develop`
   ```bash
   git checkout -b release/v0.2.0 develop
   ```

2. Update version numbers:
   - `companion/cmd/companion/version.go`
   - `relay/package.json`
   - `web/package.json`

3. Update CHANGELOG.md

4. Create PR to `main`

5. After merge, tag release:
   ```bash
   git tag -a v0.2.0 -m "Release version 0.2.0"
   git push origin v0.2.0
   ```

6. GitHub Actions will build and publish artifacts

## Architecture Decision Records (ADRs)

For significant architectural changes, create an ADR in `docs/adr/`:

```markdown
# ADR-001: Use Cloudflare Workers for Relay

## Status
Accepted

## Context
Need edge-deployed relay with low latency and high availability.

## Decision
Use Cloudflare Workers + Durable Objects instead of traditional servers.

## Consequences
**Pros:**
- Global edge deployment
- Auto-scaling
- Low cost at scale

**Cons:**
- 50ms CPU limit per request
- Learning curve for DO
- Vendor lock-in

## Alternatives Considered
1. AWS Lambda + DynamoDB
2. Self-hosted Go servers
3. Fly.io edge deployment
```

## Security

### Reporting Vulnerabilities
**Do NOT open public issues for security vulnerabilities.**

Email security@claudecompanion.com with:
- Description of vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

We'll respond within 48 hours.

### Security Checklist
- [ ] No hardcoded secrets
- [ ] Input validation on all user data
- [ ] SQL injection prevention (parameterized queries)
- [ ] XSS prevention (React escaping)
- [ ] CSRF protection (SameSite cookies)
- [ ] Rate limiting on all endpoints
- [ ] Authentication on all protected routes
- [ ] Audit logs for sensitive operations

## Performance

### Benchmarking
```bash
# Companion performance tests
cd companion && go test -bench=. ./...

# Relay load testing
cd relay && npm run test:load

# Web bundle size
cd web && npm run build && npx vite-bundle-visualizer
```

### Performance Budget
- Relay API: <100ms p95
- WebSocket latency: <300ms (WAN)
- Web TTI: <3s
- Bundle size: <500KB gzip

## Documentation

### Required Docs
- **Public APIs**: Full JSDoc/GoDoc comments
- **Complex algorithms**: Inline explanation comments
- **Config options**: Document in .env.example
- **Breaking changes**: Update migration guide

### Docs Structure
```
docs/
├── adr/              # Architecture decisions
├── api/              # API reference
├── guides/           # How-to guides
├── architecture.md   # System design
├── security.md       # Security model
├── setup.md          # Development setup
└── mobile-guide.md   # Mobile-specific features
```

## Community

### Code of Conduct
- Be respectful and inclusive
- Assume good intentions
- Provide constructive feedback
- Help others learn

### Getting Help
- **GitHub Discussions** - Questions, ideas, feedback
- **GitHub Issues** - Bug reports, feature requests
- **Discord** - Real-time chat with team and community
- **Email** - support@claudecompanion.com

## Recognition

Contributors are recognized in:
- CONTRIBUTORS.md (auto-generated from commits)
- Release notes
- Annual contributor shoutouts

Thank you for contributing to Claude Code Companion Pro! 🚀
