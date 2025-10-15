// Claude Code Companion Daemon with Device DO pattern
// This version implements the control channel pattern:
// - Single persistent connection to Device DO (control channel)
// - Per-session connections created on demand
package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"

	"github.com/yourorg/claude-companion/internal/parser"
	"github.com/yourorg/claude-companion/internal/pty"
	"github.com/yourorg/claude-companion/internal/wsclient"
	"github.com/yourorg/claude-companion/pkg/crypto"
	"github.com/yourorg/claude-companion/pkg/protocol"
)

var (
	devMode    = flag.Bool("dev", false, "Development mode (localhost relay)")
	logLevel   = flag.String("log-level", "info", "Log level (debug, info, warn, error)")
	relayURL   = flag.String("relay-url", "", "Relay WebSocket URL (overrides config)")
	token      = flag.String("token", "", "Auth token (overrides config)")
	configDir  = flag.String("config-dir", "", "Config directory (default: ~/.config/claude-companion)")
)

// Companion is the main daemon
type Companion struct {
	deviceID        crypto.DeviceID
	controlClient   *wsclient.Client // Control channel to Device DO
	config          *Config
	parser          *parser.Parser
	activeSessions  map[string]*Session
	sessionsMu      sync.RWMutex
	ctx             context.Context
	cancel          context.CancelFunc
}

// Session represents an active Claude Code session
type Session struct {
	sessionID   string
	sessionClient *wsclient.Client // Per-session WebSocket connection
	ptyManager  *pty.Manager
	ctx         context.Context
	cancel      context.CancelFunc
}

// Config holds companion configuration
type Config struct {
	RelayURL  string
	DeviceID  string
	Token     string
	ConfigDir string
}

func main() {
	flag.Parse()

	log.SetFlags(log.LstdFlags | log.Lshortfile)
	log.Println("Claude Code Companion starting (Device DO pattern)...")

	// Load configuration
	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("Failed to load config: %v", err)
	}

	// Create companion
	companion, err := NewCompanion(cfg)
	if err != nil {
		log.Fatalf("Failed to create companion: %v", err)
	}

	// Handle shutdown signals
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)

	go func() {
		<-sigCh
		log.Println("\nShutting down gracefully...")
		companion.Stop()
	}()

	// Run companion
	if err := companion.Run(); err != nil {
		log.Fatalf("Companion error: %v", err)
	}
}

// NewCompanion creates a new companion instance
func NewCompanion(cfg *Config) (*Companion, error) {
	ctx, cancel := context.WithCancel(context.Background())

	// Create control channel WebSocket client (connects to Device DO)
	controlClient := wsclient.NewClient(wsclient.Config{
		RelayURL: cfg.RelayURL,
		DeviceID: cfg.DeviceID,
		Token:    cfg.Token,
	})

	return &Companion{
		deviceID:       crypto.DeviceID(cfg.DeviceID),
		controlClient:  controlClient,
		config:         cfg,
		parser:         parser.NewParser(),
		activeSessions: make(map[string]*Session),
		ctx:            ctx,
		cancel:         cancel,
	}, nil
}

// Run starts the companion daemon
func (c *Companion) Run() error {
	// Check if device is paired
	if c.config.Token == "" {
		log.Println("\n⚠️  Device not paired!")
		log.Println("Please visit the web app to pair this device.")
		log.Printf("Device ID: %s\n", c.deviceID)
		return fmt.Errorf("device not paired")
	}

	// Connect control channel to Device DO
	log.Printf("Connecting control channel to relay: %s", c.config.RelayURL)
	if err := c.controlClient.Connect(); err != nil {
		return fmt.Errorf("failed to connect control channel: %w", err)
	}

	defer c.controlClient.Close()

	// Process messages from control channel
	log.Println("✅ Control channel connected! Waiting for session notifications...")

	for {
		select {
		case <-c.ctx.Done():
			return nil

		case msg := <-c.controlClient.Receive():
			if err := c.handleControlMessage(msg); err != nil {
				log.Printf("Error handling control message: %v", err)
			}
		}
	}
}

// handleControlMessage processes incoming messages on the control channel
func (c *Companion) handleControlMessage(msg *protocol.Message) error {
	switch msg.Type {
	case "welcome":
		var welcome map[string]interface{}
		if err := msg.ParseData(&welcome); err != nil {
			return err
		}
		log.Printf("✅ Control channel welcome! ClientID: %v", welcome["clientId"])

	case "start_session":
		// This is the key message from Device DO
		var startMsg struct {
			SessionID string `json:"sessionId"`
			DeviceID  string `json:"deviceId"`
			Recording bool   `json:"recording"`
		}
		if err := msg.ParseData(&startMsg); err != nil {
			return err
		}
		return c.startSession(startMsg.SessionID, startMsg.Recording)

	case "pong":
		// Heartbeat response
		log.Printf("[DEBUG] Received pong from control channel")

	case "error":
		var errorData map[string]interface{}
		if err := msg.ParseData(&errorData); err == nil {
			if errMsg, ok := errorData["message"].(string); ok {
				log.Printf("⚠️  Relay error: %s", errMsg)
			}
		}

	default:
		log.Printf("[Control] Unknown message type: %s", msg.Type)
	}

	return nil
}

// startSession creates a new session with its own WebSocket connection
func (c *Companion) startSession(sessionID string, recording bool) error {
	c.sessionsMu.Lock()
	// Check if session already exists
	if _, exists := c.activeSessions[sessionID]; exists {
		c.sessionsMu.Unlock()
		log.Printf("⚠️  Session %s already exists, ignoring duplicate", sessionID)
		return nil
	}
	c.sessionsMu.Unlock()

	log.Printf("🚀 Starting session: %s", sessionID)

	// Get working directory
	cwd, err := os.Getwd()
	if err != nil {
		return fmt.Errorf("failed to get working directory: %w", err)
	}

	// Find claude-code binary
	// First try the real Claude Code from the user's .local/bin
	claudeCodePath := "/Users/johnmckinley/.local/bin/claude"
	if _, err := os.Stat(claudeCodePath); err == nil {
		log.Printf("Using real Claude Code at: %s", claudeCodePath)
	} else if path, err := exec.LookPath("claude-code"); err == nil {
		claudeCodePath = path
		log.Printf("Found claude-code at: %s", claudeCodePath)
	} else if _, err := os.Stat("/Users/johnmckinley/claude_code_companion/bin/claude-code-simple"); err == nil {
		claudeCodePath = "/Users/johnmckinley/claude_code_companion/bin/claude-code-simple"
		log.Printf("Using simple test claude-code at: %s", claudeCodePath)
	} else {
		claudeCodePath = "claude-code"
		log.Printf("claude-code not found in PATH, using default name")
	}

	// Create PTY manager
	ptyMgr := pty.NewManager(pty.Config{})
	if err := ptyMgr.Start(pty.Config{
		Command: claudeCodePath,
		Args:    []string{},
		WorkDir: cwd,
		Env:     []string{},
	}); err != nil {
		return fmt.Errorf("failed to start Claude Code: %w", err)
	}

	// Create per-session WebSocket connection with sessionID
	sessionClient := wsclient.NewClient(wsclient.Config{
		RelayURL:  c.config.RelayURL,
		DeviceID:  "", // Don't send deviceId for session connections
		SessionID: sessionID, // Send sessionId instead
		Token:     c.config.Token,
	})

	sessionCtx, sessionCancel := context.WithCancel(c.ctx)

	session := &Session{
		sessionID:     sessionID,
		sessionClient: sessionClient,
		ptyManager:    ptyMgr,
		ctx:           sessionCtx,
		cancel:        sessionCancel,
	}

	// Store session
	c.sessionsMu.Lock()
	c.activeSessions[sessionID] = session
	c.sessionsMu.Unlock()

	// Start session goroutines
	go c.handleSessionStdout(session)
	go c.handleSessionMessages(session)
	go c.monitorSessionProcess(session)

	// Connect session WebSocket
	// TODO: This needs to be modified to connect with sessionId parameter
	if err := session.sessionClient.Connect(); err != nil {
		log.Printf("Failed to connect session WebSocket: %v", err)
		// Cleanup
		session.cancel()
		ptyMgr.Stop()
		c.sessionsMu.Lock()
		delete(c.activeSessions, sessionID)
		c.sessionsMu.Unlock()
		return fmt.Errorf("failed to connect session WebSocket: %w", err)
	}

	// Send session_started confirmation
	confirmMsg, _ := protocol.NewMessage(protocol.MsgTypeSessionStarted, protocol.StartSessionMessage{
		SessionID: sessionID,
		DeviceID:  c.deviceID.String(),
	})
	session.sessionClient.Send(confirmMsg)

	log.Printf("✅ Session %s started successfully", sessionID)

	return nil
}

// handleSessionStdout reads stdout from PTY and forwards to session WebSocket
func (c *Companion) handleSessionStdout(session *Session) {
	log.Printf("[DEBUG] [Session %s] handleSessionStdout starting", session.sessionID)
	stdoutReader := session.ptyManager.ReadStdout()
	log.Printf("[DEBUG] [Session %s] Got stdout reader: %v", session.sessionID, stdoutReader)
	reader := bufio.NewReader(stdoutReader)

	for {
		select {
		case <-session.ctx.Done():
			log.Printf("[DEBUG] [Session %s] handleSessionStdout context done", session.sessionID)
			return
		default:
		}

		// Read line
		log.Printf("[DEBUG] [Session %s] About to read line from PTY...", session.sessionID)
		line, err := reader.ReadString('\n')
		log.Printf("[DEBUG] [Session %s] ReadString returned: %q, err: %v", session.sessionID, line, err)
		if err != nil {
			if err == io.EOF {
				log.Printf("[Session %s] PTY closed (EOF)", session.sessionID)
				return
			}
			log.Printf("[Session %s] Error reading stdout: %v", session.sessionID, err)
			return
		}

		// Forward to session WebSocket
		stdoutMsg, _ := protocol.NewMessage(protocol.MsgTypeStdout, protocol.StdoutMessage{
			Data:      line,
			SessionID: session.sessionID,
		})
		session.sessionClient.Send(stdoutMsg)

		// Parse for alerts
		alerts := c.parser.ParseLine(line)
		for _, alert := range alerts {
			alertMsg, _ := protocol.NewMessage(protocol.MsgTypeAlert, alert)
			session.sessionClient.Send(alertMsg)
			log.Printf("🔔 [Session %s] Alert: %s - %s", session.sessionID, alert.AlertType, alert.Message)
		}
	}
}

// handleSessionMessages processes incoming messages on the session WebSocket
func (c *Companion) handleSessionMessages(session *Session) {
	for {
		select {
		case <-session.ctx.Done():
			return
		case msg := <-session.sessionClient.Receive():
			if err := c.handleSessionMessage(session, msg); err != nil {
				log.Printf("[Session %s] Error handling message: %v", session.sessionID, err)
			}
		}
	}
}

// handleSessionMessage processes a single message for a session
func (c *Companion) handleSessionMessage(session *Session, msg *protocol.Message) error {
	switch msg.Type {
	case protocol.MsgTypeStdin:
		// Handle flat stdin message format from browser: {"type":"stdin","data":"...","sessionId":"..."}
		// The Data field will just be the data string as a JSON value
		var dataStr string
		if err := msg.ParseData(&dataStr); err != nil {
			log.Printf("[Session %s] Failed to parse stdin data string", session.sessionID)
			return err
		}
		log.Printf("[DEBUG] [Session %s] Received stdin: %q", session.sessionID, dataStr)
		return session.ptyManager.WriteStdin([]byte(dataStr))

	case "stop":
		log.Printf("[Session %s] Received stop signal", session.sessionID)
		session.cancel()
		return nil

	default:
		log.Printf("[Session %s] Unknown message type: %s", session.sessionID, msg.Type)
	}

	return nil
}

// monitorSessionProcess monitors the Claude Code process for a session
func (c *Companion) monitorSessionProcess(session *Session) {
	// Wait for process to exit
	err := session.ptyManager.Wait()

	if err != nil {
		log.Printf("[Session %s] Claude Code process exited with error: %v", session.sessionID, err)
	} else {
		log.Printf("[Session %s] Claude Code process exited normally", session.sessionID)
	}

	// Cleanup session
	session.cancel()
	session.sessionClient.Close()

	c.sessionsMu.Lock()
	delete(c.activeSessions, session.sessionID)
	c.sessionsMu.Unlock()

	log.Printf("[Session %s] Session cleaned up", session.sessionID)
}

// Stop stops the companion daemon
func (c *Companion) Stop() {
	log.Println("Stopping companion daemon...")

	// Cancel main context
	c.cancel()

	// Stop all sessions
	c.sessionsMu.Lock()
	for sessionID, session := range c.activeSessions {
		log.Printf("Stopping session: %s", sessionID)
		session.cancel()
		if session.ptyManager != nil {
			session.ptyManager.Stop()
		}
		if session.sessionClient != nil {
			session.sessionClient.Close()
		}
	}
	c.activeSessions = make(map[string]*Session)
	c.sessionsMu.Unlock()

	// Close control channel
	if c.controlClient != nil {
		c.controlClient.Close()
	}

	log.Println("Companion stopped")
	os.Exit(0)
}

// loadConfig loads configuration from file and environment
func loadConfig() (*Config, error) {
	// Determine config directory
	cfgDir := *configDir
	if cfgDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil, fmt.Errorf("failed to get home directory: %w", err)
		}
		cfgDir = filepath.Join(home, ".config", "claude-companion")
	}

	// Ensure config directory exists
	if err := os.MkdirAll(cfgDir, 0700); err != nil {
		return nil, fmt.Errorf("failed to create config directory: %w", err)
	}

	// Get or create device ID
	deviceID, err := crypto.GetOrCreateDeviceID(cfgDir)
	if err != nil {
		return nil, fmt.Errorf("failed to get device ID: %w", err)
	}

	// Determine relay URL
	relayURLStr := *relayURL
	if relayURLStr == "" {
		if *devMode {
			relayURLStr = "ws://localhost:8787/ws"
		} else {
			relayURLStr = "wss://claude-companion-relay.kyliemckinleydemo.workers.dev/ws"
		}
	}

	// Load token from file or flag
	tokenStr := *token
	if tokenStr == "" {
		tokenPath := filepath.Join(cfgDir, "token")
		if data, err := os.ReadFile(tokenPath); err == nil {
			tokenStr = string(data)
		}
	}

	return &Config{
		RelayURL:  relayURLStr,
		DeviceID:  deviceID.String(),
		Token:     tokenStr,
		ConfigDir: cfgDir,
	}, nil
}
