// Package protocol defines message types for WebSocket communication
package protocol

import (
	"encoding/json"
	"time"
)

// MessageType represents the type of WebSocket message
type MessageType string

const (
	// Client -> Server
	MsgTypeStartSession MessageType = "start_session"
	MsgTypeStdin        MessageType = "stdin"
	MsgTypeStdout       MessageType = "stdout"
	MsgTypeCostUpdate   MessageType = "cost_update"
	MsgTypeAlert        MessageType = "alert"
	MsgTypePresence     MessageType = "presence"

	// Server -> Client
	MsgTypeWelcome        MessageType = "welcome"
	MsgTypeSessionStarted MessageType = "session_started"
	MsgTypeError          MessageType = "error"
)

// Message is the base structure for all WebSocket messages
type Message struct {
	Type      MessageType     `json:"type"`
	Timestamp int64           `json:"timestamp"`
	Data      json.RawMessage `json:"data,omitempty"`
}

// StartSessionMessage initiates a new session
type StartSessionMessage struct {
	SessionID string `json:"sessionId"`
	DeviceID  string `json:"deviceId"`
	Recording bool   `json:"recording"`
}

// StdinMessage contains user input
type StdinMessage struct {
	Data      string `json:"data"`
	SessionID string `json:"sessionId"`
}

// StdoutMessage contains terminal output
type StdoutMessage struct {
	Data      string `json:"data"`
	SessionID string `json:"sessionId"`
}

// CostUpdateMessage reports token usage and cost
type CostUpdateMessage struct {
	Cost      float64 `json:"cost"`
	Tokens    int     `json:"tokens"`
	SessionID string  `json:"sessionId"`
}

// AlertMessage represents a smart alert (question, error, completion)
type AlertMessage struct {
	AlertType    string                 `json:"alertType"` // "question", "error", "completion", "cost_threshold"
	Message      string                 `json:"message"`
	OptionNumber int                    `json:"optionNumber,omitempty"`
	OptionText   string                 `json:"optionText,omitempty"`
	Data         map[string]interface{} `json:"data,omitempty"`
}

// WelcomeMessage is sent when connection is established
type WelcomeMessage struct {
	ClientID  string `json:"clientId"`
	SessionID string `json:"sessionId,omitempty"`
}

// ErrorMessage contains error information
type ErrorMessage struct {
	Error   string `json:"error"`
	Message string `json:"message"`
}

// NewMessage creates a new message with timestamp
func NewMessage(msgType MessageType, data interface{}) (*Message, error) {
	dataBytes, err := json.Marshal(data)
	if err != nil {
		return nil, err
	}

	return &Message{
		Type:      msgType,
		Timestamp: time.Now().UnixMilli(),
		Data:      dataBytes,
	}, nil
}

// ParseMessage parses a JSON message into the appropriate struct
func ParseMessage(raw []byte) (*Message, error) {
	var msg Message
	if err := json.Unmarshal(raw, &msg); err != nil {
		return nil, err
	}
	return &msg, nil
}

// ParseData parses the message data into a specific type
func (m *Message) ParseData(v interface{}) error {
	return json.Unmarshal(m.Data, v)
}

// Marshal converts message to JSON bytes
func (m *Message) Marshal() ([]byte, error) {
	return json.Marshal(m)
}
