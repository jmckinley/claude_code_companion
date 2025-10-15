package parser

import (
	"testing"
)

func TestParser_Parse(t *testing.T) {
	p := NewParser()

	tests := []struct {
		name     string
		input    string
		wantType string
		wantMsg  bool
	}{
		{
			name:     "Detect ##OPT pattern",
			input:    "##OPT 1 Create new file",
			wantType: "question",
			wantMsg:  true,
		},
		{
			name:     "Detect error",
			input:    "Error: File not found",
			wantType: "error",
			wantMsg:  true,
		},
		{
			name:     "Detect completion",
			input:    "✓ Task completed successfully",
			wantType: "completion",
			wantMsg:  true,
		},
		{
			name:     "No alerts in normal output",
			input:    "Hello, this is normal output",
			wantType: "",
			wantMsg:  false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			alerts := p.Parse(tt.input)

			if tt.wantMsg {
				if len(alerts) == 0 {
					t.Errorf("Expected alerts, got none")
					return
				}

				if alerts[0].AlertType != tt.wantType {
					t.Errorf("Expected alert type %s, got %s", tt.wantType, alerts[0].AlertType)
				}
			} else {
				if len(alerts) > 0 {
					t.Errorf("Expected no alerts, got %d", len(alerts))
				}
			}
		})
	}
}

func TestParser_ParseLine(t *testing.T) {
	p := NewParser()

	line := "##OPT 2 Update configuration"
	alerts := p.ParseLine(line)

	if len(alerts) == 0 {
		t.Fatal("Expected alert, got none")
	}

	if alerts[0].OptionNumber != 2 {
		t.Errorf("Expected option 2, got %d", alerts[0].OptionNumber)
	}

	if alerts[0].OptionText != "Update configuration" {
		t.Errorf("Expected 'Update configuration', got '%s'", alerts[0].OptionText)
	}
}
