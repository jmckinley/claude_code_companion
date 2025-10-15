// Package crypto handles device identity and authentication
package crypto

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
)

// DeviceID represents a unique device identifier
type DeviceID string

// GenerateDeviceID creates a new random device ID
func GenerateDeviceID() (DeviceID, error) {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		return "", fmt.Errorf("failed to generate device ID: %w", err)
	}
	return DeviceID(hex.EncodeToString(bytes)), nil
}

// GetOrCreateDeviceID loads device ID from file or creates a new one
func GetOrCreateDeviceID(configDir string) (DeviceID, error) {
	deviceIDPath := filepath.Join(configDir, "device_id")

	// Try to load existing ID
	if data, err := os.ReadFile(deviceIDPath); err == nil {
		return DeviceID(data), nil
	}

	// Generate new ID
	id, err := GenerateDeviceID()
	if err != nil {
		return "", err
	}

	// Ensure config directory exists
	if err := os.MkdirAll(configDir, 0700); err != nil {
		return "", fmt.Errorf("failed to create config dir: %w", err)
	}

	// Save ID to file
	if err := os.WriteFile(deviceIDPath, []byte(id), 0600); err != nil {
		return "", fmt.Errorf("failed to save device ID: %w", err)
	}

	return id, nil
}

// String returns the device ID as a string
func (d DeviceID) String() string {
	return string(d)
}
