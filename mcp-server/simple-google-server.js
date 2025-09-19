const { google } = require('googleapis');
const fs = require('fs').promises;
const path = require('path');

class GoogleMCPServer {
  constructor() {
    this.gmail = null;
    this.calendar = null;
  }

  async authenticate() {
    try {
      const SCOPES = [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/calendar.readonly'
      ];
      
      const credentialsPath = path.join(__dirname, 'credentials.json');
      const tokenPath = path.join(__dirname, 'token.json');

      // Try to load existing token
      try {
        const token = await fs.readFile(tokenPath);
        const credentials = await fs.readFile(credentialsPath);
        const credentialsData = JSON.parse(credentials);
        
        // Handle both web and installed app credentials
        let clientInfo;
        if (credentialsData.web) {
          clientInfo = credentialsData.web;
        } else if (credentialsData.installed) {
          clientInfo = credentialsData.installed;
        } else {
          throw new Error('Invalid credentials format');
        }
        
        const { client_secret, client_id } = clientInfo;
        const redirectUri = 'http://localhost:3000/oauth2callback';
        
        const auth = new google.auth.OAuth2(client_id, client_secret, redirectUri);
        auth.setCredentials(JSON.parse(token));

        this.gmail = google.gmail({ version: 'v1', auth });
        this.calendar = google.calendar({ version: 'v3', auth });
        
        console.log('Google APIs authenticated successfully');
        return true;
      } catch (error) {
        throw new Error('Authentication tokens not found. Please run "npm run auth" first.');
      }
    } catch (error) {
      console.error('Authentication failed:', error.message);
      throw error;
    }
  }

  async readEmails(args = {}) {
    if (!this.gmail) {
      throw new Error('Gmail not authenticated');
    }

    const { query = '', maxResults = 10 } = args;
    
    try {
      const response = await this.gmail.users.messages.list({
        userId: 'me',
        q: query,
        maxResults,
      });

      const messages = response.data.messages || [];
      const emails = [];

      for (const message of messages.slice(0, maxResults)) {
        const emailDetail = await this.gmail.users.messages.get({
          userId: 'me',
          id: message.id,
          format: 'full',
        });

        const headers = emailDetail.data.payload.headers;
        const subject = headers.find(h => h.name === 'Subject')?.value || 'No Subject';
        const from = headers.find(h => h.name === 'From')?.value || 'Unknown Sender';
        const date = headers.find(h => h.name === 'Date')?.value || 'Unknown Date';

        // Get email body
        let body = '';
        if (emailDetail.data.payload.body.data) {
          body = Buffer.from(emailDetail.data.payload.body.data, 'base64').toString();
        } else if (emailDetail.data.payload.parts) {
          const textPart = emailDetail.data.payload.parts.find(part => part.mimeType === 'text/plain');
          if (textPart && textPart.body.data) {
            body = Buffer.from(textPart.body.data, 'base64').toString();
          }
        }

        emails.push({
          id: message.id,
          subject,
          from,
          date,
          body: body.substring(0, 500) + (body.length > 500 ? '...' : ''), // Truncate long emails
        });
      }

      return JSON.stringify({ emails, total: emails.length }, null, 2);
    } catch (error) {
      throw new Error(`Failed to read emails: ${error.message}`);
    }
  }

  async getCalendarEvents(args = {}) {
    if (!this.calendar) {
      throw new Error('Calendar not authenticated');
    }

    const now = new Date();
    const oneWeekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const {
      timeMin = now.toISOString(),
      timeMax = oneWeekLater.toISOString(),
      maxResults = 20,
    } = args;

    try {
      const response = await this.calendar.events.list({
        calendarId: 'primary',
        timeMin,
        timeMax,
        maxResults,
        singleEvents: true,
        orderBy: 'startTime',
      });

      const events = response.data.items.map(event => ({
        id: event.id,
        summary: event.summary || 'No Title',
        description: event.description || 'No Description',
        start: event.start.dateTime || event.start.date,
        end: event.end.dateTime || event.end.date,
        location: event.location || 'No Location',
        attendees: event.attendees?.map(a => a.email) || [],
      }));

      return JSON.stringify({ events, total: events.length }, null, 2);
    } catch (error) {
      throw new Error(`Failed to get calendar events: ${error.message}`);
    }
  }

  async searchEmails(args) {
    return await this.readEmails(args);
  }

  async searchCalendar(args) {
    if (!this.calendar) {
      throw new Error('Calendar not authenticated');
    }

    const { query, timeMin, timeMax } = args;
    
    try {
      const response = await this.calendar.events.list({
        calendarId: 'primary',
        q: query,
        timeMin,
        timeMax,
        singleEvents: true,
        orderBy: 'startTime',
      });

      const events = response.data.items.map(event => ({
        id: event.id,
        summary: event.summary || 'No Title',
        description: event.description || 'No Description',
        start: event.start.dateTime || event.start.date,
        end: event.end.dateTime || event.end.date,
        location: event.location || 'No Location',
      }));

      return JSON.stringify({ events, total: events.length, query }, null, 2);
    } catch (error) {
      throw new Error(`Failed to search calendar: ${error.message}`);
    }
  }

  async handleToolCall(toolName, args) {
    try {
      await this.authenticate();
      
      switch (toolName) {
        case 'read_emails':
          return await this.readEmails(args);
        case 'search_emails':
          return await this.searchEmails(args);
        case 'get_calendar_events':
          return await this.getCalendarEvents(args);
        case 'search_calendar':
          return await this.searchCalendar(args);
        default:
          throw new Error(`Unknown tool: ${toolName}`);
      }
    } catch (error) {
      throw new Error(`Tool execution failed: ${error.message}`);
    }
  }
}

// Export for use in main server
module.exports = GoogleMCPServer;