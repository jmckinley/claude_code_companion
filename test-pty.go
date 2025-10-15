package main

import (
	"bufio"
	"io"
	"log"
	"os"
	"os/exec"
	"time"

	"github.com/creack/pty"
)

func main() {
	log.Println("Starting PTY test...")

	// Create command
	cmd := exec.Command("/Users/johnmckinley/claude_code_companion/bin/claude-code-simple")
	cmd.Dir, _ = os.Getwd()

	// Start command with PTY
	ptmx, err := pty.Start(cmd)
	if err != nil {
		log.Fatalf("Failed to start PTY: %v", err)
	}
	defer ptmx.Close()

	log.Println("PTY started successfully")

	// Start goroutine to read stdout
	go func() {
		reader := bufio.NewReader(ptmx)
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				if err == io.EOF {
					log.Println("PTY closed (EOF)")
					return
				}
				log.Printf("Error reading stdout: %v", err)
				return
			}
			log.Printf("STDOUT: %q", line)
		}
	}()

	// Wait a bit for initial output
	time.Sleep(2 * time.Second)

	// Write some input
	log.Println("Writing 'help\\n' to stdin...")
	_, err = ptmx.Write([]byte("help\n"))
	if err != nil {
		log.Fatalf("Failed to write stdin: %v", err)
	}

	// Wait for response
	time.Sleep(2 * time.Second)

	// Write another command
	log.Println("Writing 'test\\n' to stdin...")
	_, err = ptmx.Write([]byte("test\n"))
	if err != nil {
		log.Fatalf("Failed to write stdin: %v", err)
	}

	// Wait for response
	time.Sleep(2 * time.Second)

	log.Println("Test complete")
}
