#!/bin/bash
# Trigger a session start in the companion daemon via HTTP

SESSION_ID=${1:?Need sessionID}
DEVICE_ID=${2:?Need deviceID}

# Send HTTP request to companion's trigger endpoint
# (Companion would need to expose an HTTP endpoint for this)

echo "Would trigger session: $SESSION_ID on device: $DEVICE_ID"
echo "Companion needs to expose HTTP endpoint at http://localhost:9876/start-session"

# Example:
# curl -X POST http://localhost:9876/start-session \
#   -H "Content-Type: application/json" \
#   -d "{\"sessionId\":\"$SESSION_ID\",\"deviceId\":\"$DEVICE_ID\",\"recording\":true}"
