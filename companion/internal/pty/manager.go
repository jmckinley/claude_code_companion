// Package pty manages pseudo-terminals for Claude Code processes
package pty

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"sync"

	"github.com/creack/pty"
)

// Manager handles PTY lifecycle for Claude Code
type Manager struct {
	cmd    *exec.Cmd
	ptmx   *os.File
	stdout io.Reader
	stdin  io.Writer
	mu     sync.Mutex
}

// Config holds PTY configuration
type Config struct {
	Command string   // Command to execute (e.g., "claude-code")
	Args    []string // Command arguments
	WorkDir string   // Working directory
	Env     []string // Environment variables
}

// NewManager creates a new PTY manager
func NewManager(cfg Config) *Manager {
	return &Manager{}
}

// Start spawns the Claude Code process in a PTY
func (m *Manager) Start(cfg Config) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.cmd != nil {
		return fmt.Errorf("process already running")
	}

	// Create command
	cmd := exec.Command(cfg.Command, cfg.Args...)
	cmd.Dir = cfg.WorkDir
	cmd.Env = append(os.Environ(), cfg.Env...)

	// Start command with PTY
	ptmx, err := pty.Start(cmd)
	if err != nil {
		return fmt.Errorf("failed to start PTY: %w", err)
	}

	m.cmd = cmd
	m.ptmx = ptmx
	m.stdout = ptmx
	m.stdin = ptmx

	return nil
}

// ReadStdout returns a reader for stdout
func (m *Manager) ReadStdout() io.Reader {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.stdout
}

// WriteStdin writes data to stdin
func (m *Manager) WriteStdin(data []byte) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.stdin == nil {
		return fmt.Errorf("stdin not available")
	}

	_, err := m.stdin.Write(data)
	return err
}

// IsRunning checks if process is still running
func (m *Manager) IsRunning() bool {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.cmd == nil || m.cmd.Process == nil {
		return false
	}

	// Check if process is still alive (Unix-specific)
	// On Windows, this would need a different approach
	return m.cmd.ProcessState == nil || !m.cmd.ProcessState.Exited()
}

// Stop terminates the Claude Code process
func (m *Manager) Stop() error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.cmd == nil || m.cmd.Process == nil {
		return nil // Already stopped
	}

	// Close PTY
	if m.ptmx != nil {
		m.ptmx.Close()
	}

	// Kill process
	if err := m.cmd.Process.Kill(); err != nil {
		return fmt.Errorf("failed to kill process: %w", err)
	}

	// Wait for process to exit
	m.cmd.Wait()

	m.cmd = nil
	m.ptmx = nil
	m.stdout = nil
	m.stdin = nil

	return nil
}

// Wait waits for the process to exit and returns the exit code
func (m *Manager) Wait() error {
	m.mu.Lock()
	cmd := m.cmd
	m.mu.Unlock()

	if cmd == nil {
		return fmt.Errorf("no process running")
	}

	return cmd.Wait()
}

// Resize resizes the PTY (for terminal window size changes)
func (m *Manager) Resize(rows, cols uint16) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.ptmx == nil {
		return fmt.Errorf("PTY not available")
	}

	return pty.Setsize(m.ptmx, &pty.Winsize{
		Rows: rows,
		Cols: cols,
	})
}
