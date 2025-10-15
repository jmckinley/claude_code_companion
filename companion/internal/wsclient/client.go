// Package wsclient handles WebSocket connection to relay
package wsclient

import (
	"context"
	"fmt"
	"log"
	"net/url"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/yourorg/claude-companion/pkg/protocol"
)

// Client manages WebSocket connection to relay
type Client struct {
	relayURL     string
	deviceID     string
	sessionID    string // For per-session connections
	token        string
	conn         *websocket.Conn
	mu           sync.Mutex
	reconnecting bool
	ctx          context.Context
	cancel       context.CancelFunc

	// Channels
	incoming chan *protocol.Message
	outgoing chan *protocol.Message
}

// Config holds WebSocket client configuration
type Config struct {
	RelayURL  string
	DeviceID  string  // For control channel connections
	SessionID string  // For per-session connections
	Token     string
}

// NewClient creates a new WebSocket client
func NewClient(cfg Config) *Client {
	ctx, cancel := context.WithCancel(context.Background())

	return &Client{
		relayURL:  cfg.RelayURL,
		deviceID:  cfg.DeviceID,
		sessionID: cfg.SessionID,
		token:     cfg.Token,
		ctx:       ctx,
		cancel:    cancel,
		incoming:  make(chan *protocol.Message, 100),
		outgoing:  make(chan *protocol.Message, 100),
	}
}

// Connect establishes WebSocket connection to relay
func (c *Client) Connect() error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.conn != nil {
		return fmt.Errorf("already connected")
	}

	// Build WebSocket URL
	u, err := url.Parse(c.relayURL)
	if err != nil {
		return fmt.Errorf("invalid relay URL: %w", err)
	}

	// Add query parameters
	q := u.Query()
	// If sessionID is set, this is a per-session connection
	if c.sessionID != "" {
		q.Set("sessionId", c.sessionID)
	} else if c.deviceID != "" {
		// Otherwise, this is a control channel connection to Device DO
		q.Set("deviceId", c.deviceID)
	}
	q.Set("token", c.token)
	q.Set("clientType", "companion")
	u.RawQuery = q.Encode()

	// Connect with timeout
	dialer := websocket.Dialer{
		HandshakeTimeout: 10 * time.Second,
	}

	conn, _, err := dialer.Dial(u.String(), nil)
	if err != nil {
		return fmt.Errorf("failed to connect: %w", err)
	}

	c.conn = conn

	// Start message handlers
	go c.readLoop()
	go c.writeLoop()

	log.Printf("[WebSocket] Connected to relay: %s", c.relayURL)

	return nil
}

// Disconnect closes the WebSocket connection
func (c *Client) Disconnect() error {
	c.mu.Lock()

	if c.conn == nil {
		c.mu.Unlock()
		return nil
	}

	// Send close message while holding the mutex to prevent concurrent writes
	c.conn.WriteMessage(
		websocket.CloseMessage,
		websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""),
	)

	// Close connection
	err := c.conn.Close()
	c.conn = nil
	c.mu.Unlock()

	log.Println("[WebSocket] Disconnected from relay")

	return err
}

// Send sends a message to the relay
func (c *Client) Send(msg *protocol.Message) error {
	select {
	case c.outgoing <- msg:
		return nil
	case <-c.ctx.Done():
		return fmt.Errorf("client closed")
	default:
		return fmt.Errorf("outgoing queue full")
	}
}

// Receive returns a channel for incoming messages
func (c *Client) Receive() <-chan *protocol.Message {
	return c.incoming
}

// readLoop reads messages from WebSocket
func (c *Client) readLoop() {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[WebSocket] Read loop panic: %v", r)
		}
		c.handleDisconnect()
	}()

	for {
		select {
		case <-c.ctx.Done():
			return
		default:
		}

		c.mu.Lock()
		conn := c.conn
		c.mu.Unlock()

		if conn == nil {
			return
		}

		// Read message
		_, data, err := conn.ReadMessage()
		if err != nil {
			if websocket.IsCloseError(err, websocket.CloseNormalClosure) {
				log.Println("[WebSocket] Connection closed normally")
			} else {
				log.Printf("[WebSocket] Read error: %v", err)
			}
			c.handleDisconnect()
			return
		}

		// Parse message
		msg, err := protocol.ParseMessage(data)
		if err != nil {
			log.Printf("[WebSocket] Failed to parse message: %v", err)
			continue
		}

		// Send to incoming channel
		select {
		case c.incoming <- msg:
		case <-c.ctx.Done():
			return
		default:
			log.Println("[WebSocket] Incoming queue full, dropping message")
		}
	}
}

// writeLoop sends messages to WebSocket
func (c *Client) writeLoop() {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[WebSocket] Write loop panic: %v", r)
		}
	}()

	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-c.ctx.Done():
			return

		case msg := <-c.outgoing:
			c.mu.Lock()
			conn := c.conn
			c.mu.Unlock()

			if conn == nil {
				continue
			}

			// Marshal message
			data, err := msg.Marshal()
			if err != nil {
				log.Printf("[WebSocket] Failed to marshal message: %v", err)
				continue
			}

			// Send message
			if err := conn.WriteMessage(websocket.TextMessage, data); err != nil {
				log.Printf("[WebSocket] Write error: %v", err)
				c.handleDisconnect()
				return
			}

		case <-ticker.C:
			// Send ping
			c.mu.Lock()
			conn := c.conn
			c.mu.Unlock()

			if conn != nil {
				if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
					log.Printf("[WebSocket] Ping error: %v", err)
					c.handleDisconnect()
					return
				}
			}
		}
	}
}

// handleDisconnect handles connection loss and initiates reconnection
func (c *Client) handleDisconnect() {
	c.mu.Lock()
	if c.reconnecting {
		c.mu.Unlock()
		return
	}
	c.reconnecting = true
	c.mu.Unlock()

	log.Println("[WebSocket] Connection lost, attempting to reconnect...")

	// Close existing connection
	c.Disconnect()

	// Reconnect with exponential backoff
	backoff := 1 * time.Second
	maxBackoff := 60 * time.Second

	for {
		select {
		case <-c.ctx.Done():
			return
		case <-time.After(backoff):
		}

		log.Printf("[WebSocket] Reconnecting (backoff: %v)...", backoff)

		if err := c.Connect(); err != nil {
			log.Printf("[WebSocket] Reconnect failed: %v", err)

			// Exponential backoff
			backoff *= 2
			if backoff > maxBackoff {
				backoff = maxBackoff
			}
		} else {
			log.Println("[WebSocket] Reconnected successfully")
			c.mu.Lock()
			c.reconnecting = false
			c.mu.Unlock()
			return
		}
	}
}

// Close shuts down the client
func (c *Client) Close() error {
	c.cancel()
	return c.Disconnect()
}

// IsConnected returns true if connected to relay
func (c *Client) IsConnected() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.conn != nil
}
