# Google API Setup Guide

## Overview
This guide will help you set up Google API access for the MCP server to enable Gmail and Calendar integration with your LLM interface.

## Prerequisites
- Node.js 14 or higher
- A Google account
- Access to Google Cloud Console

## Step-by-Step Setup

### 1. Create Google Cloud Project
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click "Create Project" and give it a name (e.g., "LLM Gmail Calendar Access")
3. Select the project once created

### 2. Enable Required APIs
1. In your Google Cloud project, go to "APIs & Services" > "Library"
2. Search for and enable:
   - **Gmail API**
   - **Google Calendar API**

### 3. Configure OAuth Consent Screen
1. Go to "APIs & Services" > "OAuth consent screen"
2. Choose "External" user type (unless you have a Google Workspace account)
3. Fill in the required information:
   - App name: "LLM Email Calendar Assistant"
   - User support email: Your email
   - Developer contact: Your email
4. Save and continue through the scopes (no additional scopes needed)
5. Add your email as a test user
6. Submit for review (for external apps) or keep in testing mode

### 4. Create OAuth2 Credentials
1. Go to "APIs & Services" > "Credentials"
2. Click "Create Credentials" > "OAuth 2.0 Client IDs"
3. Choose "Desktop application" as the application type
4. Give it a name (e.g., "LLM Desktop Client")
5. Click "Create"

### 5. Download and Install Credentials
1. Click the download icon (⬇️) next to your OAuth2 client
2. Save the downloaded JSON file as `credentials.json` in the `mcp-server` folder
3. The file should be located at: `mcp-server/credentials.json`

### 6. Install Dependencies and Authenticate
Open a terminal/command prompt and navigate to the `mcp-server` directory:

```bash
cd mcp-server
npm install
npm run auth
```

This will:
- Install all required Node.js packages
- Launch your default browser for Google authentication
- Save authentication tokens for future use

### 7. Start the Application
Navigate back to the main directory and start the server:

```bash
cd ..
npm start
```

The server will start on `http://localhost:3000` and automatically launch the MCP server for Google integration.

## Testing Your Setup

Once everything is running, you can test the integration by asking questions like:

### Email Queries
- "What emails did I receive today?"
- "Show me emails from [sender name]"
- "Find emails about [topic]"
- "What are my recent emails?"

### Calendar Queries  
- "What meetings do I have today?"
- "Show me tomorrow's calendar"
- "When is my next meeting?"
- "What events do I have this week?"

## Available MCP Tools

The MCP server provides these tools to the LLM:

### Email Tools
- **read_emails**: Retrieves recent emails with optional date filtering
- **search_emails**: Searches emails by query string, sender, or subject

### Calendar Tools
- **get_calendar_events**: Gets upcoming calendar events with date range
- **search_calendar**: Searches calendar events by query or time period

## Troubleshooting

### Authentication Issues
- **Problem**: Browser doesn't open during `npm run auth`
  - **Solution**: Copy the URL from the terminal and paste it into your browser manually

- **Problem**: "Access blocked" error during authentication  
  - **Solution**: Make sure your email is added as a test user in the OAuth consent screen

### API Issues
- **Problem**: "Gmail API has not been used" error
  - **Solution**: Verify the Gmail API is enabled in Google Cloud Console

- **Problem**: "Calendar API has not been used" error
  - **Solution**: Verify the Google Calendar API is enabled in Google Cloud Console

### File Issues
- **Problem**: "credentials.json not found"
  - **Solution**: Ensure the file is in the correct location: `mcp-server/credentials.json`

- **Problem**: "Permission denied" errors
  - **Solution**: Check that the scopes in your OAuth setup include Gmail and Calendar read access

### MCP Server Issues
- **Problem**: MCP server fails to start
  - **Solution**: Check the console logs for specific errors and ensure all dependencies are installed

## Security Notes

- Your email and calendar data never leaves your local machine
- The authentication tokens are stored locally in `mcp-server/token.json`
- The MCP server only provides read-only access to your data
- All API calls are made directly from your machine to Google's servers

## File Structure

After setup, your `mcp-server` directory should contain:
```
mcp-server/
├── credentials.json (your Google OAuth credentials)
├── token.json (generated after authentication)
├── package.json
├── google-mcp-server.js
└── setup-auth.js
```

## Need Help?

If you encounter issues:
1. Check the console logs for specific error messages
2. Verify all APIs are enabled in Google Cloud Console
3. Ensure your email is added as a test user
4. Try deleting `token.json` and running `npm run auth` again