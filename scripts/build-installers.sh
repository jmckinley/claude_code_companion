#!/bin/bash
set -e

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

CONFIG_FILE=".deploy-config"

if [ -f "$CONFIG_FILE" ]; then
    source "$CONFIG_FILE"
fi

RELAY_URL=${RELAY_URL:-"wss://your-relay.workers.dev/ws"}
VERSION=${VERSION:-"1.0.0"}

echo -e "${BLUE}Building Companion Installers${NC}"
echo ""

cd companion

# Create dist directory
rm -rf dist
mkdir -p dist/{macos,linux,windows}

echo "Building binaries for all platforms..."
make build-all

echo ""
echo -e "${BLUE}━━━ macOS Installer ━━━${NC}"

# macOS installer
cp bin/companion-darwin-arm64 dist/macos/companion

cat > dist/macos/config.yaml <<EOF
relay:
  url: ${RELAY_URL}
  reconnect: true
device:
  name: "My Mac"
claude:
  path: "/usr/local/bin/claude-code"
EOF

cat > dist/macos/install.sh <<'EOF'
#!/bin/bash
set -e

echo "Installing Claude Code Companion..."
echo ""

# Check if running on macOS
if [[ "$OSTYPE" != "darwin"* ]]; then
    echo "Error: This installer is for macOS only"
    exit 1
fi

# Install binary
echo "Installing companion to /usr/local/bin..."
sudo mkdir -p /usr/local/bin
sudo cp companion /usr/local/bin/claude-companion
sudo chmod +x /usr/local/bin/claude-companion

# Install config
echo "Creating config directory..."
mkdir -p ~/.config/claude-companion
if [ ! -f ~/.config/claude-companion/config.yaml ]; then
    cp config.yaml ~/.config/claude-companion/
    echo "Config installed to ~/.config/claude-companion/config.yaml"
else
    echo "Config already exists, skipping"
fi

# Create LaunchAgent for auto-start
echo "Setting up auto-start..."
mkdir -p ~/Library/LaunchAgents
cat > ~/Library/LaunchAgents/com.claude-companion.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.claude-companion</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/claude-companion</string>
        <string>start</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardErrorPath</key>
    <string>/tmp/claude-companion.err</string>
    <key>StandardOutPath</key>
    <string>/tmp/claude-companion.out</string>
</dict>
</plist>
PLIST

launchctl load ~/Library/LaunchAgents/com.claude-companion.plist 2>/dev/null || true

echo ""
echo "✅ Installation complete!"
echo ""
echo "Next steps:"
echo "  1. Pair your device:"
echo "     claude-companion pair --code YOUR_CODE"
echo ""
echo "  2. Start the companion:"
echo "     claude-companion start"
echo ""
echo "  3. The companion will auto-start on login"
echo ""
EOF

chmod +x dist/macos/install.sh

cat > dist/macos/README.md <<EOF
# Claude Code Companion - macOS Installer

## Installation

\`\`\`bash
chmod +x install.sh
./install.sh
\`\`\`

## Usage

1. Get a pairing code from the web app
2. Pair your device:
   \`\`\`bash
   claude-companion pair --code 123456
   \`\`\`

3. Start companion:
   \`\`\`bash
   claude-companion start
   \`\`\`

## Uninstall

\`\`\`bash
sudo rm /usr/local/bin/claude-companion
rm -rf ~/.config/claude-companion
launchctl unload ~/Library/LaunchAgents/com.claude-companion.plist
rm ~/Library/LaunchAgents/com.claude-companion.plist
\`\`\`
EOF

cd dist
tar -czf macos-installer.tar.gz macos/
echo -e "${GREEN}✓${NC} macOS installer: companion/dist/macos-installer.tar.gz"
cd ..

echo ""
echo -e "${BLUE}━━━ Linux Installer ━━━${NC}"

# Linux installer
cp bin/companion-linux-amd64 dist/linux/companion

cp dist/macos/config.yaml dist/linux/

cat > dist/linux/install.sh <<'EOF'
#!/bin/bash
set -e

echo "Installing Claude Code Companion..."
echo ""

# Check if running on Linux
if [[ "$OSTYPE" != "linux-gnu"* ]]; then
    echo "Error: This installer is for Linux only"
    exit 1
fi

# Install binary
echo "Installing companion to /usr/local/bin..."
sudo mkdir -p /usr/local/bin
sudo cp companion /usr/local/bin/claude-companion
sudo chmod +x /usr/local/bin/claude-companion

# Install config
echo "Creating config directory..."
mkdir -p ~/.config/claude-companion
if [ ! -f ~/.config/claude-companion/config.yaml ]; then
    cp config.yaml ~/.config/claude-companion/
    echo "Config installed to ~/.config/claude-companion/config.yaml"
else
    echo "Config already exists, skipping"
fi

# Create systemd service for auto-start
echo "Setting up auto-start..."
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/claude-companion.service <<SERVICE
[Unit]
Description=Claude Code Companion
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/claude-companion start
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
SERVICE

systemctl --user daemon-reload
systemctl --user enable claude-companion.service
systemctl --user start claude-companion.service

echo ""
echo "✅ Installation complete!"
echo ""
echo "Next steps:"
echo "  1. Pair your device:"
echo "     claude-companion pair --code YOUR_CODE"
echo ""
echo "  2. Check status:"
echo "     systemctl --user status claude-companion"
echo ""
echo "  3. View logs:"
echo "     journalctl --user -u claude-companion -f"
echo ""
EOF

chmod +x dist/linux/install.sh

cp dist/macos/README.md dist/linux/README.md

cd dist
tar -czf linux-installer.tar.gz linux/
echo -e "${GREEN}✓${NC} Linux installer: companion/dist/linux-installer.tar.gz"
cd ..

echo ""
echo -e "${BLUE}━━━ Windows Installer ━━━${NC}"

# Windows installer
cp bin/companion-windows-amd64.exe dist/windows/companion.exe

cat > dist/windows/config.yaml <<EOF
relay:
  url: ${RELAY_URL}
  reconnect: true
device:
  name: "My PC"
claude:
  path: "C:\\Program Files\\Claude\\claude-code.exe"
EOF

cat > dist/windows/install.bat <<'EOF'
@echo off
echo Installing Claude Code Companion...
echo.

REM Check for admin privileges
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo Error: This installer requires administrator privileges
    echo Please right-click and select "Run as administrator"
    pause
    exit /b 1
)

REM Install binary
echo Installing companion to C:\Program Files\Claude Companion...
mkdir "C:\Program Files\Claude Companion" 2>nul
copy /Y companion.exe "C:\Program Files\Claude Companion\claude-companion.exe"

REM Add to PATH
setx /M PATH "%PATH%;C:\Program Files\Claude Companion"

REM Install config
echo Creating config directory...
mkdir "%USERPROFILE%\.claude-companion" 2>nul
if not exist "%USERPROFILE%\.claude-companion\config.yaml" (
    copy /Y config.yaml "%USERPROFILE%\.claude-companion\config.yaml"
    echo Config installed to %USERPROFILE%\.claude-companion\config.yaml
) else (
    echo Config already exists, skipping
)

REM Create scheduled task for auto-start
echo Setting up auto-start...
schtasks /create /tn "Claude Companion" /tr "\"C:\Program Files\Claude Companion\claude-companion.exe\" start" /sc onlogon /rl highest /f >nul 2>&1

echo.
echo Installation complete!
echo.
echo Next steps:
echo   1. Pair your device:
echo      claude-companion pair --code YOUR_CODE
echo.
echo   2. Start the companion:
echo      claude-companion start
echo.
echo   3. The companion will auto-start on login
echo.
pause
EOF

cat > dist/windows/README.md <<EOF
# Claude Code Companion - Windows Installer

## Installation

1. Right-click \`install.bat\`
2. Select "Run as administrator"

## Usage

1. Get a pairing code from the web app
2. Pair your device:
   \`\`\`
   claude-companion pair --code 123456
   \`\`\`

3. Start companion:
   \`\`\`
   claude-companion start
   \`\`\`

## Uninstall

Run as administrator:
\`\`\`
rmdir /s "C:\Program Files\Claude Companion"
rmdir /s "%USERPROFILE%\.claude-companion"
schtasks /delete /tn "Claude Companion" /f
\`\`\`
EOF

cd dist
zip -r windows-installer.zip windows/ > /dev/null
echo -e "${GREEN}✓${NC} Windows installer: companion/dist/windows-installer.zip"
cd ..

echo ""
echo -e "${GREEN}╔════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║  Installers Built Successfully! ✓              ║${NC}"
echo -e "${GREEN}╚════════════════════════════════════════════════╝${NC}"
echo ""
echo "Installers created in companion/dist/:"
echo "  - macos-installer.tar.gz    (macOS Intel + ARM)"
echo "  - linux-installer.tar.gz    (Linux x86_64)"
echo "  - windows-installer.zip     (Windows x86_64)"
echo ""
echo "Distribution options:"
echo "  1. Upload to GitHub Releases"
echo "  2. Host on your website"
echo "  3. Create Homebrew formula (macOS)"
echo "  4. Create apt/yum repository (Linux)"
echo ""

cd ..
