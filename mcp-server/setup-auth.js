const { google } = require('googleapis');
const fs = require('fs').promises;
const path = require('path');

async function setupAuthentication() {
  console.log('Setting up Google API authentication...');
  
  const SCOPES = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/calendar.readonly'
  ];
  
  const credentialsPath = path.join(__dirname, 'credentials.json');
  const tokenPath = path.join(__dirname, 'token.json');

  try {
    // Check if credentials.json exists
    await fs.access(credentialsPath);
    console.log('✓ Found credentials.json');
  } catch (error) {
    console.error('❌ credentials.json not found!');
    console.log('\nPlease follow these steps:');
    console.log('1. Go to https://console.cloud.google.com/');
    console.log('2. Create a new project or select an existing one');
    console.log('3. Enable Gmail API and Google Calendar API');
    console.log('4. Create OAuth 2.0 credentials (Desktop application)');
    console.log('5. Download the credentials.json file');
    console.log('6. Place it in the mcp-server directory');
    process.exit(1);
  }

  try {
    console.log('Starting OAuth flow...');
    
    // Read and parse credentials
    const credentialsContent = await fs.readFile(credentialsPath, 'utf-8');
    const credentials = JSON.parse(credentialsContent);
    
    // Handle both web and installed app credentials
    let clientInfo;
    if (credentials.web) {
      clientInfo = credentials.web;
    } else if (credentials.installed) {
      clientInfo = credentials.installed;
    } else {
      throw new Error('Invalid credentials format');
    }

    const { client_id, client_secret } = clientInfo;
    
    // Use localhost redirect URI for desktop apps
    const redirectUri = 'http://localhost:3000/oauth2callback';
    
    const oAuth2Client = new google.auth.OAuth2(
      client_id,
      client_secret,
      redirectUri
    );

    // Generate auth URL
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
      prompt: 'consent'
    });

    console.log('\n🔗 Please visit this URL to authorize the application:');
    console.log(authUrl);
    console.log('\n📋 After granting permission, you will be redirected to a localhost page.');
    console.log('Copy the "code" parameter from the URL and paste it here:');

    // Get authorization code from user input
    const readline = require('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const code = await new Promise((resolve) => {
      rl.question('\nEnter authorization code: ', (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    });

    // Exchange code for tokens
    const { tokens } = await oAuth2Client.getToken(code);
    oAuth2Client.setCredentials(tokens);
    
    // Save the token
    await fs.writeFile(tokenPath, JSON.stringify(tokens, null, 2));
    console.log('✓ Authentication successful!');
    console.log('✓ Token saved to token.json');
    
    // Test the connection
    console.log('\nTesting Gmail connection...');
    const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });
    const profile = await gmail.users.getProfile({ userId: 'me' });
    console.log(`✓ Connected to Gmail: ${profile.data.emailAddress}`);
    
    console.log('\nTesting Calendar connection...');
    const calendar = google.calendar({ version: 'v3', auth: oAuth2Client });
    const calendars = await calendar.calendarList.list();
    console.log(`✓ Connected to Calendar: Found ${calendars.data.items.length} calendars`);
    
    console.log('\n🎉 Setup complete! You can now run the MCP server.');
    
  } catch (error) {
    console.error('❌ Authentication failed:', error.message);
    process.exit(1);
  }
}

setupAuthentication();