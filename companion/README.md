# Claude Code Companion - Companion Daemon

Go daemon that runs on your development machine to enable remote access to Claude Code.

## Features

- **PTY Management**: Spawns and controls Claude Code in a pseudo-terminal
- **WebSocket Client**: Maintains reverse connection to relay (outbound-only, no open ports)
- **Smart Alerts**: Parses stdout for ##OPT patterns, errors, and completion signals
- **Auto-Reconnect**: Exponential backoff reconnection on network failures
- **Session Recording**: Streams session data to relay for replay
- **File Upload**: Secure file upload with sandboxing
- **Cost Tracking**: Reports token usage for cost analysis

## Installation

### macOS

```bash
# Build binary
make build

# Install locally
make install-local

# Or install as LaunchAgent (auto-start on login)
./scripts/install-macos.sh
```

### Linux

```bash
# Build binary
make build

# Install as systemd service
sudo ./scripts/install-linux.sh
```

### Windows

```powershell
# Build binary
.\scripts\build-windows.ps1

# Install as Windows Service
.\scripts\install-windows.ps1
```

## Configuration

Configuration is stored in `~/.config/claude-companion/`:

```
~/.config/claude-companion/
├── device_id       # Unique device identifier
├── token           # Auth token (after pairing)
└── config.json     # Optional configuration
```

### Environment Variables

- `RELAY_URL` - Relay WebSocket URL (default: wss://relay.claudecompanion.com/ws)
- `LOG_LEVEL` - Logging verbosity (debug, info, warn, error)

### Command Line Flags

```bash
companion \
  --dev                       # Development mode (localhost relay)
  --relay-url <url>           # Override relay URL
  --token <token>             # Override auth token
  --config-dir <path>         # Custom config directory
  --log-level <level>         # Log level
```

## Device Pairing

1. Start companion: `companion`
2. Note your Device ID (printed on first run)
3. Visit web app: https://app.claudecompanion.com/pair
4. Enter 6-digit pairing code
5. Companion will connect automatically

## Development

### Build

```bash
# Current platform
make build

# All platforms
make build-all

# Output: bin/companion, bin/shim
```

### Test

```bash
# Run tests
make test

# With coverage
go test -coverprofile=coverage.out ./...
go tool cover -html=coverage.out
```

### Run Locally

```bash
# Development mode (connects to localhost:8787)
go run cmd/companion/main.go --dev --log-level=debug
```

## Architecture

```
┌─────────────────────────────────────────────────┐
│ Companion Daemon                                │
│                                                 │
│  ┌─────────────┐                               │
│  │ PTY Manager │                               │
│  │ (pty pkg)   │                               │
│  └──────┬──────┘                               │
│         │                                       │
│         │ stdout                                │
│         ▼                                       │
│  ┌─────────────┐      ┌──────────────┐        │
│  │   Parser    │─────▶│ Alert System │        │
│  │             │      └──────────────┘        │
│  └─────────────┘                               │
│         │                                       │
│         │ messages                              │
│         ▼                                       │
│  ┌─────────────┐                               │
│  │ WS Client   │──────────────────────────┐   │
│  │             │     Outbound WSS         │   │
│  └─────────────┘                          │   │
└───────────────────────────────────────────┼───┘
                                            │
                                            ▼
                                    ┌──────────────┐
                                    │    Relay     │
                                    │ (Cloudflare) │
                                    └──────────────┘
```

## Security

### No Inbound Ports
- Companion only makes outbound connections
- No firewall configuration needed
- Works behind NAT/corporate firewalls

### Device Authentication
- Unique device ID stored in `~/.config/claude-companion/device_id`
- JWT tokens with 30-day expiry
- Pairing code expires in 10 minutes

### Process Isolation
- Claude Code runs in separate PTY
- File uploads sandboxed to temp directory
- No access to SSH keys or credentials

## Monitoring

### Logs

```bash
# View logs (macOS LaunchAgent)
tail -f ~/Library/Logs/claude-companion.log

# View logs (Linux systemd)
journalctl -u claude-companion -f

# View logs (manual run)
companion --log-level=debug
```

### Health Check

```bash
# Check if running
ps aux | grep companion

# Check connection status
# (Monitor logs for "Connected to relay" message)
```

## Troubleshooting

### Connection Issues

**Problem**: "Failed to connect to relay"

```bash
# Check relay is reachable
curl -I https://relay.claudecompanion.com/health

# Try development mode
companion --dev
```

### PTY Issues

**Problem**: "Failed to start Claude Code"

```bash
# Verify claude-code is installed
which claude-code

# Check PATH
echo $PATH

# Test manually
claude-code
```

### Pairing Issues

**Problem**: "Device not paired"

```bash
# Check token exists
cat ~/.config/claude-companion/token

# Request new pairing code via web app

# Set token manually (for testing)
echo "your-token" > ~/.config/claude-companion/token
```

### Permission Issues

**Problem**: "Permission denied"

```bash
# Fix config directory permissions
chmod 700 ~/.config/claude-companion

# Fix token permissions
chmod 600 ~/.config/claude-companion/token
```

## Uninstallation

### macOS

```bash
# Stop and remove LaunchAgent
launchctl unload ~/Library/LaunchAgents/com.claudecompanion.companion.plist
rm ~/Library/LaunchAgents/com.claudecompanion.companion.plist

# Remove binary
sudo rm /usr/local/bin/companion
sudo rm /usr/local/bin/claude-code-shim

# Remove config
rm -rf ~/.config/claude-companion
```

### Linux

```bash
# Stop and disable service
sudo systemctl stop claude-companion
sudo systemctl disable claude-companion

# Remove service file
sudo rm /etc/systemd/system/claude-companion.service
sudo systemctl daemon-reload

# Remove binary
sudo rm /usr/local/bin/companion

# Remove config
rm -rf ~/.config/claude-companion
```

## Performance

- **Memory**: ~10-20MB idle, ~50MB during session
- **CPU**: <1% idle, 5-10% during active session
- **Network**: ~1KB/s idle (ping), 10-100KB/s during session
- **Disk**: Minimal (logs only, no local recording)

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md) for development guidelines.

## License

See [LICENSE](../LICENSE)
