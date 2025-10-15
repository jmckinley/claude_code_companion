#!/bin/bash
# Install Companion as macOS LaunchAgent
set -e

echo "Installing Claude Code Companion for macOS..."

# Build binary
echo "Building companion..."
cd "$(dirname "$0")/.."
make build

# Install to /usr/local/bin
echo "Installing binary to /usr/local/bin..."
sudo cp bin/companion /usr/local/bin/companion
sudo cp bin/shim /usr/local/bin/claude-code-shim
sudo chmod +x /usr/local/bin/companion
sudo chmod +x /usr/local/bin/claude-code-shim

# Create LaunchAgent plist
PLIST="$HOME/Library/LaunchAgents/com.claudecompanion.companion.plist"
mkdir -p "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.claudecompanion.companion</string>

    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/companion</string>
        <string>--log-level</string>
        <string>info</string>
    </array>

    <key>RunAtLoad</key>
    <true/>

    <key>KeepAlive</key>
    <dict>
        <key>SuccessfulExit</key>
        <false/>
    </dict>

    <key>StandardOutPath</key>
    <string>$HOME/Library/Logs/claude-companion.log</string>

    <key>StandardErrorPath</key>
    <string>$HOME/Library/Logs/claude-companion-error.log</string>

    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    </dict>
</dict>
</plist>
EOF

# Load LaunchAgent
echo "Loading LaunchAgent..."
launchctl load "$PLIST"

echo ""
echo "✅ Installation complete!"
echo ""
echo "Companion is now running as a LaunchAgent."
echo "It will start automatically on login."
echo ""
echo "To pair your device:"
echo "1. Visit https://app.claudecompanion.com/pair"
echo "2. Enter the 6-digit code"
echo ""
echo "To view logs:"
echo "  tail -f ~/Library/Logs/claude-companion.log"
echo ""
echo "To stop:"
echo "  launchctl unload ~/Library/LaunchAgents/com.claudecompanion.companion.plist"
echo ""
