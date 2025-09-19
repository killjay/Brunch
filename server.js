const express = require('express');
const cors = require('cors');
const Anthropic = require('@anthropic-ai/sdk');
const { spawn } = require('child_process');
const path = require('path');
const nodemailer = require('nodemailer');
const { google } = require('googleapis');
const ApifyService = require('./services/apifyService.js');
const BrightDataService = require('./services/brightDataService.js');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 3001;

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Initialize scraping services
const apifyService = new ApifyService(process.env.APIFY_TOKEN);
const brightDataService = new BrightDataService(
  process.env.BRIGHT_DATA_BEARER_TOKEN,
  process.env.BRIGHT_DATA_BROWSER_WS
);

// Gmail API Setup
const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

// Set credentials if refresh token is available
if (process.env.GOOGLE_REFRESH_TOKEN) {
  oauth2Client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN
  });
}

const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

// MCP Server integration
let mcpServer = null;

// Start MCP server
function startMCPServer() {
  try {
    const GoogleMCPServer = require('./mcp-server/simple-google-server.js');
    mcpServer = new GoogleMCPServer();
    console.log('MCP Server initialized');
  } catch (error) {
    console.error('MCP Server Error:', error.message);
    mcpServer = null;
  }
}

// Helper function to call MCP tools
async function callMCPTool(toolName, args = {}) {
  if (!mcpServer) {
    throw new Error('MCP Server not running');
  }
  
  try {
    const result = await mcpServer.handleToolCall(toolName, args);
    return result;
  } catch (error) {
    console.error('MCP Tool Error:', error.message);
    throw error;
  }
}

// Check if query is related to email or calendar
function isEmailOrCalendarQuery(message) {
  const emailKeywords = ['email', 'gmail', 'mail', 'inbox', 'message', 'sender', 'recipient'];
  const calendarKeywords = ['calendar', 'meeting', 'appointment', 'event', 'schedule', 'today', 'tomorrow', 'next week'];
  
  const lowerMessage = message.toLowerCase();
  return emailKeywords.some(keyword => lowerMessage.includes(keyword)) ||
         calendarKeywords.some(keyword => lowerMessage.includes(keyword));
}

// Middleware
app.use(cors());
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

// Data Collection Endpoints

// Apify scraping endpoint
app.post('/api/scrape/apify', async (req, res) => {
  try {
    const { url, type = 'auto', options = {} } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    console.log(`Starting Apify scraping for: ${url} (type: ${type})`);
    
    let result;
    switch (type) {
      case 'contact':
        result = await apifyService.scrapeContactDetails({ ...options, url });
        break;
      case 'maps':
        result = await apifyService.scrapeGoogleMaps({ ...options, searchQuery: url });
        break;
      case 'tiktok':
        result = await apifyService.scrapeTikTok({ ...options, url });
        break;
      case 'reddit':
        result = await apifyService.scrapeReddit({ ...options, url });
        break;
      case 'instagram':
        result = await apifyService.scrapeInstagram({ ...options, url });
        break;
      case 'apollo':
        result = await apifyService.scrapeApollo({ ...options, url });
        break;
      default:
        result = await apifyService.smartScrape(url, { type, ...options });
    }

    if (result.success) {
      res.json({ 
        success: true, 
        data: result.results,
        source: 'apify',
        runId: result.runId
      });
    } else {
      res.status(500).json({ 
        success: false, 
        error: result.error,
        source: 'apify'
      });
    }
  } catch (error) {
    console.error('Apify scraping error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error',
      details: error.message
    });
  }
});

// Bright Data scraping endpoint
app.post('/api/scrape/brightdata', async (req, res) => {
  try {
    const { url, type = 'auto', options = {} } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    console.log(`Starting Bright Data scraping for: ${url} (type: ${type})`);
    
    let result;
    switch (type) {
      case 'search':
        const query = options.query || url;
        result = await brightDataService.searchGoogle(query, options);
        break;
      case 'unlock':
        result = await brightDataService.unlockWebpage(url, options);
        break;
      case 'browser':
        const scrapingFunction = options.scrapingFunction || ((page) => page.content());
        result = await brightDataService.scrapeBrowser(url, scrapingFunction, options);
        break;
      case 'booking':
        result = await brightDataService.scrapeBooking(
          options.location || 'New York',
          options.checkIn || new Date(Date.now() + 86400000).toISOString().split('T')[0],
          options.checkOut || new Date(Date.now() + 172800000).toISOString().split('T')[0]
        );
        break;
      case 'ecommerce':
        result = await brightDataService.scrapeEcommerce(url);
        break;
      case 'social':
        result = await brightDataService.scrapeSocialMedia(url);
        break;
      case 'news':
        result = await brightDataService.scrapeNews(url);
        break;
      default:
        result = await brightDataService.smartScrape(url, type);
    }

    if (result.success) {
      res.json({ 
        success: true, 
        data: result.data,
        source: 'brightdata'
      });
    } else {
      res.status(500).json({ 
        success: false, 
        error: result.error,
        source: 'brightdata'
      });
    }
  } catch (error) {
    console.error('Bright Data scraping error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error',
      details: error.message
    });
  }
});

// Enhanced Claude API endpoint with scraping integration
app.post('/api/claude/with-data', async (req, res) => {
  try {
    const { message: userMessage, scrapingRequests = [], dataUrl } = req.body;

    if (!userMessage) {
      return res.status(400).json({ error: 'Message is required' });
    }

    // Check if user wants to send email to Justin
    const shouldSendEmail = userMessage.toLowerCase().includes('send this to justin') || 
                           userMessage.toLowerCase().includes('email this to justin') ||
                           userMessage.toLowerCase().includes('send to justin');
    
    if (shouldSendEmail) {
      console.log('Email request detected in message');
      
      // Send email with the query content
      try {
        const emailResponse = await fetch('http://localhost:3001/api/send-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            to: 'justin.07823@gmail.com',
            subject: 'Query Content from Version Comparison Tool',
            content: `
              <html>
                <body>
                  <h2>Query Content</h2>
                  <div style="background-color: #f5f5f5; padding: 15px; border-radius: 5px; margin: 10px 0;">
                    <strong>Original Query:</strong><br>
                    ${userMessage.replace(/\n/g, '<br>')}
                  </div>
                  ${dataUrl ? `
                  <div style="margin: 10px 0;">
                    <strong>Data Source:</strong> ${dataUrl}
                  </div>` : ''}
                  ${scrapingRequests.length > 0 ? `
                  <div style="margin: 10px 0;">
                    <strong>Data Sources:</strong><br>
                    ${scrapingRequests.map(req => `• ${req.url}`).join('<br>')}
                  </div>` : ''}
                  <div style="margin-top: 20px; font-size: 12px; color: #666;">
                    Sent from Version Comparison Tool<br>
                    Timestamp: ${new Date().toISOString()}
                  </div>
                </body>
              </html>
            `,
            fromQuery: userMessage
          })
        });
        
        const emailResult = await emailResponse.json();
        console.log('Email send result:', emailResult);
        
        // Return a response indicating email was sent
        return res.json({
          response: `✅ Email sent to Justin successfully!\n\n${emailResult.message}\n\nYour query content has been delivered to justin.07823@gmail.com.`,
          emailSent: true,
          emailDetails: emailResult.details,
          scrapedData: [],
          dataCollected: false
        });
        
      } catch (emailError) {
        console.error('Failed to send email:', emailError);
        return res.json({
          response: `❌ Failed to send email to Justin: ${emailError.message}\n\nYour query was: "${userMessage}"`,
          emailSent: false,
          emailError: emailError.message,
          scrapedData: [],
          dataCollected: false
        });
      }
    }

    console.log('Enhanced Claude request with data collection:', userMessage);
    console.log('Scraping requests:', scrapingRequests);
    if (dataUrl) console.log('Legacy dataUrl format:', dataUrl);

    let scrapedData = [];
    
    // Handle legacy dataUrl format for backward compatibility
    let actualScrapingRequests = [...scrapingRequests];
    if (dataUrl && scrapingRequests.length === 0) {
      actualScrapingRequests = [{
        url: dataUrl,
        service: 'apify',
        options: {}
      }];
      console.log('Converted legacy dataUrl to scraping request');
    }
    
    // Execute scraping requests if provided
    if (actualScrapingRequests.length > 0) {
      console.log(`Processing ${actualScrapingRequests.length} scraping requests...`);
      
      for (const request of actualScrapingRequests) {
        try {
          let result;
          if (request.service === 'apify') {
            result = await apifyService.smartScrape(request.url, request.options || {});
          } else if (request.service === 'brightdata') {
            result = await brightDataService.smartScrape(request.url, request.type || 'auto');
          }
          
          if (result && result.success) {
            // Limit to top 10 items to avoid token limits
            const limitedData = Array.isArray(result.data || result.results) 
              ? (result.data || result.results).slice(0, 10)
              : result.data || result.results;
              
            scrapedData.push({
              url: request.url,
              service: request.service,
              data: limitedData,
              itemCount: Array.isArray(result.data || result.results) ? (result.data || result.results).length : 1,
              limitedTo: Array.isArray(result.data || result.results) ? Math.min(10, (result.data || result.results).length) : 1,
              timestamp: new Date().toISOString()
            });
          }
        } catch (error) {
          console.error(`Scraping error for ${request.url}:`, error.message);
          scrapedData.push({
            url: request.url,
            service: request.service,
            error: error.message,
            timestamp: new Date().toISOString()
          });
        }
      }
    }

    // Prepare enhanced system prompt with scraped data
    let systemPrompt = `You are Claude, a helpful AI assistant with access to real-time data collection capabilities.`;
    
    if (scrapedData.length > 0) {
      systemPrompt += `\n\nREAL-TIME DATA COLLECTED:\n`;
      scrapedData.forEach((item, index) => {
        systemPrompt += `\nData Source ${index + 1}:\n`;
        systemPrompt += `URL: ${item.url}\n`;
        systemPrompt += `Service: ${item.service}\n`;
        systemPrompt += `Timestamp: ${item.timestamp}\n`;
        if (item.itemCount && item.limitedTo) {
          systemPrompt += `Items: Top ${item.limitedTo} of ${item.itemCount} total items\n`;
        }
        if (item.data) {
          systemPrompt += `Data: ${JSON.stringify(item.data, null, 2)}\n`;
        } else if (item.error) {
          systemPrompt += `Error: ${item.error}\n`;
        }
        systemPrompt += `\n---\n`;
      });
      
      systemPrompt += `\nPlease use this real-time data to provide accurate, up-to-date information in your response. Reference specific data points when relevant. Note: Large datasets have been limited to the top 10 most recent items for analysis.`;
    }

    // Call Claude API
    const message = await anthropic.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-3-5-sonnet-20241022',
      max_tokens: 4000,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: userMessage
        }
      ]
    });

    const response = message.content[0].text;

    res.json({ 
      response,
      scrapedData,
      dataCollected: scrapedData.length > 0
    });
  } catch (error) {
    console.error('Enhanced Claude API error:', error);
    res.status(500).json({ 
      error: 'Failed to process request',
      details: error.message
    });
  }
});

// Claude API endpoint for contextual follow-up queries
app.post('/api/claude/follow-up', async (req, res) => {
  try {
    const { message: userMessage, parentContext, parentSummary, parentContent } = req.body;

    if (!userMessage) {
      return res.status(400).json({ error: 'Message is required' });
    }

    console.log('Sending follow-up message to Claude:', userMessage);
    console.log('With parent context:', parentContext);
    console.log('With parent content:', parentContent ? 'Available' : 'Not provided');

    let systemPrompt = `You are Claude, a helpful AI assistant. You are responding to a follow-up question based on a previous discussion.

PREVIOUS CONVERSATION CONTEXT:
- Original Query: "${parentContext || 'No previous context available'}"
- Previous Analysis Summary: "${parentSummary || 'No previous summary available'}"`;

    // Include the full parent content if available
    if (parentContent && parentContent.length > 0) {
      systemPrompt += `

COMPLETE PREVIOUS RESPONSE:
${parentContent.join('\n')}`;
    }

    systemPrompt += `

INSTRUCTIONS:
- Build upon the previous discussion and analysis shown above
- Reference specific points from the previous response when relevant
- Provide a detailed response that directly addresses the new question
- Maintain consistency with the previous analysis and conclusions
- If the new question relates to something mentioned in the previous response, elaborate on it specifically`;

    let additionalContext = "";

    // Check if the query is about email or calendar
    if (isEmailOrCalendarQuery(userMessage)) {
      try {
        console.log('Detected email/calendar follow-up query, fetching data from MCP...');
        
        // Determine what data to fetch based on the query
        if (userMessage.toLowerCase().includes('email') || userMessage.toLowerCase().includes('mail')) {
          const emailData = await callMCPTool('read_emails', { maxResults: 10 });
          const emailText = typeof emailData === 'string' ? emailData : JSON.stringify(emailData);
          additionalContext += `\n\nCURRENT EMAIL DATA:\n${emailText}`;
        }
        
        if (userMessage.toLowerCase().includes('calendar') || userMessage.toLowerCase().includes('meeting') || 
            userMessage.toLowerCase().includes('schedule') || userMessage.toLowerCase().includes('event')) {
          const calendarData = await callMCPTool('get_calendar_events', { maxResults: 10 });
          const calendarText = typeof calendarData === 'string' ? calendarData : JSON.stringify(calendarData);
          additionalContext += `\n\nCURRENT CALENDAR DATA:\n${calendarText}`;
        }

        systemPrompt += `\n\nYou also have access to the user's Gmail and Google Calendar data. Use this information when relevant to the follow-up question.`;
        
      } catch (mcpError) {
        console.error('MCP Error in follow-up:', mcpError.message);
        additionalContext = `\n\nNote: Unable to fetch email/calendar data. Error: ${mcpError.message}`;
      }
    }

    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 20000,
      temperature: 0.7, // Slightly lower temperature for follow-up questions
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: `NEW FOLLOW-UP QUESTION: ${userMessage}${additionalContext}`
        }
      ]
    });

    console.log('Claude follow-up response received');

    res.json({
      success: true,
      response: message.content[0].text,
      usage: message.usage,
      hasEmailCalendarData: additionalContext.length > 0,
      isFollowUp: true
    });

  } catch (error) {
    console.error('Error calling Claude API for follow-up:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get follow-up response from Claude',
      details: error.message
    });
  }
});

// Claude API endpoint
app.post('/api/claude', async (req, res) => {
  try {
    const { message: userMessage } = req.body;

    if (!userMessage) {
      return res.status(400).json({ error: 'Message is required' });
    }

    console.log('Sending message to Claude:', userMessage);

    let systemPrompt = "You are Claude, a helpful AI assistant.";
    let additionalContext = "";

    // Check if the query is about email or calendar
    if (isEmailOrCalendarQuery(userMessage)) {
      try {
        console.log('Detected email/calendar query, fetching data from MCP...');
        
        // Determine what data to fetch based on the query
        if (userMessage.toLowerCase().includes('email') || userMessage.toLowerCase().includes('mail')) {
          const emailData = await callMCPTool('read_emails', { maxResults: 10 });
          // Handle direct string response from simplified MCP server
          const emailText = typeof emailData === 'string' ? emailData : JSON.stringify(emailData);
          additionalContext += `\n\nCurrent Email Data:\n${emailText}`;
        }
        
        if (userMessage.toLowerCase().includes('calendar') || userMessage.toLowerCase().includes('meeting') || 
            userMessage.toLowerCase().includes('schedule') || userMessage.toLowerCase().includes('event')) {
          const calendarData = await callMCPTool('get_calendar_events', { maxResults: 10 });
          // Handle direct string response from simplified MCP server
          const calendarText = typeof calendarData === 'string' ? calendarData : JSON.stringify(calendarData);
          additionalContext += `\n\nCurrent Calendar Data:\n${calendarText}`;
        }

        systemPrompt = `You are Claude, a helpful AI assistant with access to the user's Gmail and Google Calendar data. 
        Use the provided email and calendar information to answer questions about the user's emails, meetings, and schedule.
        Be specific and helpful in your responses, referencing actual data when available.`;
        
      } catch (mcpError) {
        console.error('MCP Error:', mcpError.message);
        additionalContext = `\n\nNote: Unable to fetch email/calendar data. Error: ${mcpError.message}`;
      }
    }

    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 20000,
      temperature: 1,
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: userMessage + additionalContext
        }
      ]
    });

    console.log('Claude response received');

    res.json({
      success: true,
      response: message.content[0].text,
      usage: message.usage,
      hasEmailCalendarData: additionalContext.length > 0
    });

  } catch (error) {
    console.error('Error calling Claude API:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get response from Claude',
      details: error.message
    });
  }
});

// Email sending endpoint
app.post('/api/send-email', async (req, res) => {
  try {
    const { to, subject, content, fromQuery } = req.body;
    
    console.log(`Sending email to: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Content length: ${content?.length || 0} characters`);
    
    // Check if Gmail API is properly configured
    if (!process.env.GOOGLE_REFRESH_TOKEN) {
      console.log('Gmail API not configured, simulating email send');
      
      console.log('EMAIL SIMULATION:');
      console.log('To:', to);
      console.log('Subject:', subject);
      console.log('Content:', content);
      
      return res.json({
        success: true,
        message: `Email simulated (Gmail API not configured) - would be sent to ${to}`,
        details: {
          to,
          subject,
          contentLength: content?.length || 0,
          timestamp: new Date().toISOString(),
          simulated: true
        }
      });
    }

    // Create email message
    const emailLines = [
      `To: ${to}`,
      `Subject: ${subject}`,
      'Content-Type: text/html; charset=utf-8',
      '',
      content
    ];
    
    const email = emailLines.join('\r\n');
    const encodedEmail = Buffer.from(email).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

    // Send email using Gmail API
    const result = await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw: encodedEmail
      }
    });

    console.log('Email sent successfully:', result.data.id);
    
    res.json({
      success: true,
      message: `Email sent successfully to ${to}`,
      details: {
        to,
        subject,
        contentLength: content?.length || 0,
        timestamp: new Date().toISOString(),
        messageId: result.data.id,
        simulated: false
      }
    });
    
  } catch (error) {
    console.error('Email sending error:', error);
    
    // If it's an authentication error, provide helpful message
    if (error.message.includes('invalid_grant') || error.message.includes('unauthorized')) {
      return res.status(401).json({
        success: false,
        error: 'Gmail authentication failed',
        details: 'Please check your Google API credentials and refresh token'
      });
    }
    
    res.status(500).json({
      success: false,
      error: 'Failed to send email',
      details: error.message
    });
  }
});

// Test page for TikTok integration
app.get('/test', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
        <title>TikTok Integration Test</title>
        <style>
            body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
            .test-button { background: #3b82f6; color: white; padding: 12px 24px; border: none; border-radius: 6px; cursor: pointer; font-size: 16px; margin: 10px 0; }
            .test-button:hover { background: #2563eb; }
            .result { margin-top: 20px; padding: 15px; background: #f3f4f6; border-radius: 6px; white-space: pre-wrap; }
            .success { background: #d1fae5; border-left: 4px solid #10b981; }
            .error { background: #fee2e2; border-left: 4px solid #ef4444; }
            .loading { background: #fef3c7; border-left: 4px solid #f59e0b; }
        </style>
    </head>
    <body>
        <h1>🎯 TikTok Integration Test</h1>
        <p>Test your TikTok scraping integration with Claude AI</p>
        
        <button class="test-button" onclick="testTikTokIntegration()">
            🧪 Test TikTok Scraping + Claude Analysis
        </button>
        
        <div id="result"></div>

        <script>
            async function testTikTokIntegration() {
                const resultDiv = document.getElementById('result');
                resultDiv.className = 'result loading';
                resultDiv.textContent = '🔄 Testing TikTok integration... This may take 30-60 seconds.';
                
                try {
                    const response = await fetch('/api/test-tiktok');
                    const data = await response.json();
                    
                    if (data.success) {
                        resultDiv.className = 'result success';
                        resultDiv.textContent = \`✅ SUCCESS!

📊 Scraped Data: \${data.scrapedDataCount} items
📝 Claude Response: \${data.responseLength} characters

🎉 TikTok integration is working perfectly!

Claude's Response Preview:
\${data.data.response ? data.data.response.substring(0, 500) + '...' : 'No response'}\`;
                    } else {
                        resultDiv.className = 'result error';
                        resultDiv.textContent = \`❌ TEST FAILED

Error: \${data.error}
Details: \${JSON.stringify(data.details, null, 2)}\`;
                    }
                } catch (error) {
                    resultDiv.className = 'result error';
                    resultDiv.textContent = \`❌ TEST FAILED

Network Error: \${error.message}\`;
                }
            }
        </script>
    </body>
    </html>
  `);
});

// Test endpoint for TikTok integration
app.get('/api/test-tiktok', async (req, res) => {
  try {
    console.log('Testing TikTok integration...');
    
    const response = await fetch('http://localhost:3001/api/claude/with-data', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: 'What are the latest trends in San Francisco based on the TikTok data?',
        scrapingRequests: [{
          url: 'https://www.tiktok.com/tag/sanfrancisco',
          service: 'apify',
          options: {
            resultsPerPage: 20  // Get 20 items, server will limit to top 10
          }
        }]
      })
    });

    if (response.ok) {
      const data = await response.json();
      res.json({
        success: true,
        message: 'TikTok integration test successful!',
        scrapedDataCount: data.scrapedData ? data.scrapedData.length : 0,
        responseLength: data.response ? data.response.length : 0,
        data: data
      });
    } else {
      const errorData = await response.json();
      res.status(500).json({
        success: false,
        error: 'TikTok integration test failed',
        details: errorData
      });
    }
  } catch (error) {
    console.error('TikTok test error:', error);
    res.status(500).json({
      success: false,
      error: 'TikTok test failed',
      details: error.message
    });
  }
});

// Global error handling
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

app.listen(port, () => {
  console.log(`Server successfully started!`);
  console.log(`Server running at http://localhost:${port}`);
  console.log(`Claude API endpoint: http://localhost:${port}/api/claude`);
  
  // Start MCP server for Google integration
  try {
    startMCPServer();
  } catch (error) {
    console.warn('Warning: Could not start MCP server:', error.message);
    console.log('Email and calendar features will not be available');
  }
}).on('error', (error) => {
  console.error('Server failed to start:', error);
  process.exit(1);
});