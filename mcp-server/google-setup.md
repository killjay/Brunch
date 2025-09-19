# Google API Configuration
# 
# To set up Google API access:
# 1. Go to Google Cloud Console (https://console.cloud.google.com/)
# 2. Create a new project or select existing one
# 3. Enable Gmail API and Google Calendar API
# 4. Create OAuth 2.0 credentials (Desktop application)
# 5. Download the credentials.json file and place it in this mcp-server directory
# 6. Update the .env file with the required scopes

# Required Google API Scopes
GOOGLE_SCOPES=https://www.googleapis.com/auth/gmail.readonly,https://www.googleapis.com/auth/calendar.readonly
GOOGLE_CREDENTIALS_PATH=./mcp-server/credentials.json
GOOGLE_TOKEN_PATH=./mcp-server/token.json

# MCP Server Configuration  
MCP_SERVER_PORT=3002