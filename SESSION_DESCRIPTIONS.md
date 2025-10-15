# Claude-Generated Session Descriptions

## Overview

Sessions now support AI-generated descriptions to help users quickly identify and organize their Claude Code sessions. This feature was added to provide more context and make session management easier.

## Database Schema

Two new columns were added to the `sessions` table:
- `description` (TEXT): The Claude-generated description of the session
- `description_generated_at` (DATETIME): Timestamp when the description was generated

## API Endpoint

### Update Session Description
`PUT /api/sessions/:sessionId/description`

**Authentication**: Required (Bearer token)

**Request Body**:
```json
{
  "description": "Working on authentication bug fix for login flow"
}
```

**Response**:
```json
{
  "success": true,
  "description": "Working on authentication bug fix for login flow"
}
```

## Usage

The description can be set at any time during or after a session. The typical flow is:

1. **Session Creation**: Session is created without a description
2. **Activity Analysis**: After some terminal activity, Claude analyzes the context
3. **Description Generation**: Claude generates a concise description based on:
   - Commands executed
   - Files being edited
   - Error messages or logs
   - User's stated intent
4. **Update via API**: The web frontend calls the PUT endpoint to save the description

## Implementation Details

- Descriptions are stored in D1 database for persistence
- The `description_generated_at` timestamp helps track when descriptions were last updated
- Descriptions are included in session list and detail API responses
- Maximum description length is not enforced at database level (TEXT type)

## Example Descriptions

- "Debugging WebSocket connection issues in relay"
- "Implementing Device Durable Object for multi-session support"
- "Adding session description feature with database migration"
- "Refactoring authentication middleware"

## Future Enhancements

Potential improvements to consider:
- Auto-generate descriptions after X minutes of activity
- Allow users to manually edit descriptions
- Use descriptions for session search/filtering
- Generate descriptions using Claude's streaming API for real-time updates
