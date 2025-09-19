# Version Comparison Tool with Claude LLM Integration

A React TypeScript application with Claude AI integration for intelligent query responses.

## Features

- **Claude AI Integration**: Direct integration with Anthropic's Claude API
- **Real-time Responses**: Send queries and get AI-powered responses
- **Modern UI**: Clean interface with loading states and error handling
- **Full-screen Layout**: Optimized for maximum screen usage
- **TypeScript**: Fully typed for better development experience

## API Integration

This application integrates with **Anthropic's Claude API** using:
- **Model**: Claude 3 Sonnet
- **Max Tokens**: 20,000
- **Temperature**: 1.0
- **Secure Backend**: API key stored securely on server

## Getting Started

### Prerequisites

- Node.js (version 14 or higher)
- npm or yarn
- Anthropic API Key

### Installation

1. Install dependencies:
```bash
npm install
```

2. Set up environment variables:
   - The `.env` file is already configured with your API key
   - Make sure your Anthropic API key is valid

3. Start both frontend and backend:
```bash
# Option 1: Run both simultaneously
npm run dev:full

# Option 2: Run separately
# Terminal 1 - Backend server
npm run server

# Terminal 2 - Frontend development server  
npm run dev
```

4. Open your browser and navigate to `http://localhost:5174/`

### Usage

1. **Enter your query** in the search input field
2. **Click "Send"** to submit your question to Claude
3. **View the AI response** displayed below the search bar
4. **Error handling** will show if there are any issues

### Scripts

- `npm run dev` - Start frontend development server only
- `npm run server` - Start backend API server only  
- `npm run dev:full` - Start both frontend and backend
- `npm run build` - Build for production
- `npm run lint` - Run ESLint

## Project Structure

```
├── src/
│   ├── VersionComparisonTool.tsx  # Main component with Claude integration
│   ├── main.tsx                   # App entry point
│   └── index.css                  # Global styles
├── server.js                      # Express server for Claude API
├── .env                          # Environment variables (API key)
├── index.html                    # HTML template
├── package.json                  # Dependencies and scripts
├── tsconfig.json                 # TypeScript configuration
└── README.md                     # This file
```

## API Endpoints

### Backend Server (Port 3001)

- `GET /health` - Health check endpoint
- `POST /api/claude` - Send messages to Claude AI

### Example API Usage

```javascript
// Request
POST http://localhost:3001/api/claude
Content-Type: application/json

{
  "message": "What is the capital of France?"
}

// Response
{
  "success": true,
  "response": "The capital of France is Paris...",
  "usage": {
    "input_tokens": 8,
    "output_tokens": 25
  }
}
```

## Technologies Used

- **React 18** - UI framework
- **TypeScript** - Type safety
- **Vite** - Fast build tool
- **Express.js** - Backend API server
- **Anthropic SDK** - Official Claude API client
- **Axios** - HTTP client for API calls
- **Tailwind CSS** - Styling (via CDN)

## Environment Variables

```bash
ANTHROPIC_API_KEY=your_api_key_here
PORT=3001
```

## Security Notes

- ✅ API key stored securely in backend `.env` file
- ✅ API calls made through backend proxy (not directly from frontend)
- ✅ CORS properly configured
- ✅ Input validation and error handling

## Features Implemented

- ✅ Claude AI integration with official SDK
- ✅ Real-time query and response handling
- ✅ Loading states and error handling
- ✅ Responsive design
- ✅ TypeScript interfaces for API responses
- ✅ Backend API server with Express
- ✅ Environment-based configuration

## Example Queries to Try

- "Explain quantum computing in simple terms"
- "Write a Python function to sort a list"
- "What are the benefits of renewable energy?"
- "Help me plan a vacation to Japan"
- "Explain the difference between React and Vue"