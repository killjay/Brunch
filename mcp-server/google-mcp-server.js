const { google } = require('googleapis');
const fs = require('fs').promises;
const path = require('path');

class GoogleMCPServer {
  constructor() {
    this.server = null;
    this.gmail = null;
    this.calendar = null;
  }

  async initialize() {
    try {
      // Dynamic import for ES modules
      const { Server } = await import('@modelcontextprotocol/sdk/server/index.js');
      const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
      
      this.server = new Server(
        {
          name: 'google-integration-server',
          version: '1.0.0',
        },
        {
          capabilities: {
            tools: {},
          },
        }
      );
      
      this.StdioServerTransport = StdioServerTransport;
      
      // Setup handlers after server is created
      await this.setupHandlers();
      
      console.log('MCP Server initialized successfully');
    } catch (error) {
      console.error('Failed to initialize MCP server:', error);
      throw error;
    }
  }

  async setupHandlers() {
    // Tools list handler
    this.server.setRequestHandler(
      'tools/list',
      async () => {
        return {
          tools: [
            {
              name: 'read_emails',
              description: 'Read recent emails from Gmail',
              inputSchema: {
                type: 'object',
                properties: {
                  query: {
                    type: 'string',
                    description: 'Gmail search query (optional)',
                  },
                  maxResults: {
                    type: 'number',
                    description: 'Maximum number of emails to return (default: 10)',
                  },
                },
              },
            },
            {
              name: 'search_emails',
              description: 'Search emails by specific criteria',
              inputSchema: {
                type: 'object',
                properties: {
                  query: {
                    type: 'string',
                    description: 'Search query (e.g., "from:example@gmail.com", "subject:meeting")',
                    required: true,
                  },
                  maxResults: {
                    type: 'number',
                    description: 'Maximum number of results (default: 10)',
                  },
                },
              },
            },
            {
              name: 'get_calendar_events',
              description: 'Get upcoming calendar events',
              inputSchema: {
                type: 'object',
                properties: {
                  timeMin: {
                    type: 'string',
                    description: 'Start time (ISO format, default: now)',
                  },
                  timeMax: {
                    type: 'string',
                    description: 'End time (ISO format, default: 1 week from now)',
                  },
                  maxResults: {
                    type: 'number',
                    description: 'Maximum number of events (default: 20)',
                  },
                },
              },
            },
            {
              name: 'search_calendar',
              description: 'Search calendar events by query',
              inputSchema: {
                type: 'object',
                properties: {
                  query: {
                    type: 'string',
                    description: 'Search query for event titles/descriptions',
                    required: true,
                  },
                  timeMin: {
                    type: 'string',
                    description: 'Start time (ISO format)',
                  },
                  timeMax: {
                    type: 'string',
                    description: 'End time (ISO format)',
                  },
                },
              },
            },
          ],
        };
      }
    );

    // Tools call handler
    this.server.setRequestHandler(
      'tools/call',
      async (request) => {
        const { name, arguments: args } = request.params;

        try {
          switch (name) {
            case 'read_emails':
              return await this.readEmails(args);
            case 'search_emails':
              return await this.searchEmails(args);
            case 'get_calendar_events':
              return await this.getCalendarEvents(args);
            case 'search_calendar':
              return await this.searchCalendar(args);
            default:
              throw new Error(`Unknown tool: ${name}`);
          }
        } catch (error) {
          return {
            content: [
              {
                type: 'text',
                text: `Error: ${error.message}`,
              },
            ],
            isError: true,
          };
        }
      }
    );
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
      let auth;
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
        
        auth = new google.auth.OAuth2(client_id, client_secret, redirectUri);
        auth.setCredentials(JSON.parse(token));
      } catch (error) {
        throw new Error('Authentication tokens not found. Please run "npm run auth" first.');
      }

      this.gmail = google.gmail({ version: 'v1', auth });
      this.calendar = google.calendar({ version: 'v3', auth });
      
      console.log('Google APIs authenticated successfully');
    } catch (error) {
      console.error('Authentication failed:', error.message);
      throw new Error('Failed to authenticate with Google APIs. Please check your credentials.');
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

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ emails, total: emails.length }, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to read emails: ${error.message}`);
    }
  }

  async searchEmails(args) {
    return await this.readEmails(args);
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

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ events, total: events.length }, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to get calendar events: ${error.message}`);
    }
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

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ events, total: events.length, query }, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to search calendar: ${error.message}`);
    }
  }

  async run() {
    try {
      await this.initialize();
      await this.authenticate();
      
      const transport = new this.StdioServerTransport();
      await this.server.connect(transport);
      
      console.log('Google MCP Server running...');
    } catch (error) {
      console.error('Failed to start MCP server:', error);
      process.exit(1);
    }
  }
}

// Start the server
if (require.main === module) {
  const server = new GoogleMCPServer();
  server.run().catch(console.error);
}

module.exports = GoogleMCPServer;