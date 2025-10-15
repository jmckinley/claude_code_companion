// Package parser extracts smart alerts from stdout
package parser

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/yourorg/claude-companion/pkg/protocol"
)

// Parser extracts alerts from terminal output
type Parser struct {
	optPattern   *regexp.Regexp
	errorPattern *regexp.Regexp
}

// NewParser creates a new stdout parser
func NewParser() *Parser {
	return &Parser{
		optPattern:   regexp.MustCompile(`##OPT (\d+) (.+)`),
		errorPattern: regexp.MustCompile(`(?i)(error|exception|fatal):`),
	}
}

// Parse analyzes output and extracts alerts
func (p *Parser) Parse(output string) []protocol.AlertMessage {
	var alerts []protocol.AlertMessage

	// Detect ##OPT patterns (Claude Code options)
	matches := p.optPattern.FindAllStringSubmatch(output, -1)
	for _, match := range matches {
		if len(match) >= 3 {
			optNum := 0
			if _, err := fmt.Sscanf(match[1], "%d", &optNum); err == nil {
				alerts = append(alerts, protocol.AlertMessage{
					AlertType:    "question",
					OptionNumber: optNum,
					OptionText:   match[2],
					Message:      "Claude Code is asking for input",
				})
			}
		}
	}

	// Detect errors
	if p.errorPattern.MatchString(output) {
		// Extract first line containing error
		lines := strings.Split(output, "\n")
		for _, line := range lines {
			if p.errorPattern.MatchString(line) {
				alerts = append(alerts, protocol.AlertMessage{
					AlertType: "error",
					Message:   truncate(line, 200),
				})
				break
			}
		}
	}

	// Detect completion signals
	if strings.Contains(output, "✓") || strings.Contains(output, "✅") ||
	   strings.Contains(output, "Done") || strings.Contains(output, "Complete") {
		alerts = append(alerts, protocol.AlertMessage{
			AlertType: "completion",
			Message:   "Task completed successfully",
		})
	}

	return alerts
}

// ParseLine processes a single line of output
func (p *Parser) ParseLine(line string) []protocol.AlertMessage {
	return p.Parse(line)
}

// truncate limits string length
func truncate(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}
