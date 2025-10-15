-- Add description column to sessions table for Claude-generated session descriptions
ALTER TABLE sessions ADD COLUMN description TEXT;
ALTER TABLE sessions ADD COLUMN description_generated_at DATETIME;
