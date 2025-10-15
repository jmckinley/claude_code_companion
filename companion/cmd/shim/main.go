// Claude Code Shim
// Wrapper around claude-code that intercepts and analyzes traffic
package main

import (
	"fmt"
	"os"
	"os/exec"
)

func main() {
	// This is a placeholder shim that simply passes through to claude-code
	// In the future, this could:
	// - Inject cost tracking
	// - Intercept API calls
	// - Add custom context
	// - Implement local fallback

	// Find claude-code binary
	claudeCode, err := exec.LookPath("claude-code")
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error: claude-code not found in PATH\n")
		os.Exit(1)
	}

	// Execute claude-code with all arguments
	cmd := exec.Command(claudeCode, os.Args[1:]...)
	cmd.Stdin = os.Stdin
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr

	if err := cmd.Run(); err != nil {
		if exitErr, ok := err.(*exec.ExitError); ok {
			os.Exit(exitErr.ExitCode())
		}
		fmt.Fprintf(os.Stderr, "Error running claude-code: %v\n", err)
		os.Exit(1)
	}
}
