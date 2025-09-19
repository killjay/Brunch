import React, { useState } from 'react';
import axios from 'axios';

interface Position {
  x: number;
  y: number;
}

interface DraggableCardProps {
  version: string;
  children: React.ReactNode;
  position: Position;
  onDragEnd: (cardId: string, newPosition: Position) => void;
}

interface ClaudeResponse {
  success: boolean;
  response?: string;
  error?: string;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
}

const DraggableCard: React.FC<DraggableCardProps> = ({ version, children, position, onDragEnd }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsDragging(true);
    setOffset({
      x: e.clientX - position.x,
      y: e.clientY - position.y
    });
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (isDragging) {
      onDragEnd(version, {
        x: e.clientX - offset.x,
        y: e.clientY - offset.y
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  React.useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, offset]);

  return (
    <div
      className={`absolute bg-white border border-gray-300 rounded-lg p-6 cursor-move shadow-lg ${isDragging ? 'opacity-75 z-50' : 'z-10'}`}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: '400px',
        maxHeight: '500px'
      }}
      onMouseDown={handleMouseDown}
    >
      {children}
    </div>
  );
};

const VersionComparisonTool: React.FC = () => {
  const [query, setQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [enableDataCollection, setEnableDataCollection] = useState<boolean>(false);
  const [dataCollectionUrl, setDataCollectionUrl] = useState<string>('');
  const [responseCards, setResponseCards] = useState<Array<{
    id: string;
    query: string;
    response: string;
    position: Position;
    perspective?: string;
    emailSent?: boolean;
  }>>([]);

  const perspectives = [
    { 
      key: 'analytical', 
      name: 'Analytical Perspective',
      prompt: 'Analyze this from a data-driven, logical perspective. Focus on facts, evidence, and systematic analysis.'
    },
    { 
      key: 'creative', 
      name: 'Creative Perspective',
      prompt: 'Approach this creatively and innovatively. Think outside the box and explore unique angles and possibilities.'
    },
    { 
      key: 'practical', 
      name: 'Practical Perspective',
      prompt: 'Focus on practical implementation and real-world application. Consider feasibility, resources, and actionable steps.'
    }
  ];

  const handleSend = async () => {
    if (!query.trim()) {
      setError('Please enter a query');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const endpoint = enableDataCollection ? 'http://localhost:3001/api/claude/with-data' : 'http://localhost:3001/api/claude';
      
      const requestBody = enableDataCollection 
        ? { 
            message: query,
            dataUrl: dataCollectionUrl || undefined,
            scrapingRequests: dataCollectionUrl ? [{
              url: dataCollectionUrl,
              service: 'apify',
              options: {}
            }] : []
          }
        : { message: query };

      const result = await axios.post<any>(endpoint, requestBody);

      if ((result.data.success && result.data.response) || result.data.response) {
        const responseText = result.data.response || result.data.result;
        
        // Create a new response card
        const newCard = {
          id: `response-${Date.now()}`,
          query: query,
          response: responseText,
          emailSent: result.data.emailSent || false,
          position: {
            x: Math.random() * (window.innerWidth - 400),
            y: Math.random() * (window.innerHeight - 300) + 100
          }
        };
        
        setResponseCards(prev => [...prev, newCard]);
        setQuery('');
      } else {
        setError(result.data.error || 'Failed to get response');
      }
    } catch (err: any) {
      console.error('Error calling Claude API:', err);
      setError(err.response?.data?.error || 'Failed to connect to server');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateFromSelected = async (perspectiveKey: string) => {
    if (!query.trim()) {
      setError('Please enter a query first');
      return;
    }

    const perspective = perspectives.find(p => p.key === perspectiveKey);
    if (!perspective) return;

    setLoading(true);
    setError('');

    try {
      const enhancedQuery = `${perspective.prompt}\n\nOriginal Query: ${query}`;
      
      const endpoint = enableDataCollection ? 'http://localhost:3001/api/claude/with-data' : 'http://localhost:3001/api/claude';
      
      const requestBody = enableDataCollection 
        ? { 
            message: enhancedQuery,
            dataUrl: dataCollectionUrl || undefined,
            scrapingRequests: dataCollectionUrl ? [{
              url: dataCollectionUrl,
              service: 'apify',
              options: {}
            }] : []
          }
        : { message: enhancedQuery };

      const result = await axios.post<any>(endpoint, requestBody);

      if ((result.data.success && result.data.response) || result.data.response) {
        const responseText = result.data.response || result.data.result;
        
        const newCard = {
          id: `response-${Date.now()}-${perspectiveKey}`,
          query: query,
          response: responseText,
          perspective: perspective.name,
          emailSent: result.data.emailSent || false,
          position: {
            x: Math.random() * (window.innerWidth - 400),
            y: Math.random() * (window.innerHeight - 300) + 100
          }
        };
        
        setResponseCards(prev => [...prev, newCard]);
      } else {
        setError(result.data.error || 'Failed to get response');
      }
    } catch (err: any) {
      console.error('Error calling Claude API:', err);
      setError(err.response?.data?.error || 'Failed to connect to server');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate3Perspectives = async () => {
    if (!query.trim()) {
      setError('Please enter a query first');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Generate all three perspectives
      for (const perspective of perspectives) {
        await handleGenerateFromSelected(perspective.key);
        // Small delay between requests to avoid overwhelming the server
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } catch (err: any) {
      console.error('Error generating perspectives:', err);
      setError('Failed to generate all perspectives');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailToJustin = async () => {
    if (!query.trim()) {
      setError('Please enter a query first');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const emailQuery = `send this to justin: ${query}`;
      
      const endpoint = enableDataCollection ? 'http://localhost:3001/api/claude/with-data' : 'http://localhost:3001/api/claude';
      
      const requestBody = enableDataCollection 
        ? { 
            message: emailQuery,
            dataUrl: dataCollectionUrl || undefined,
            scrapingRequests: dataCollectionUrl ? [{
              url: dataCollectionUrl,
              service: 'apify',
              options: {}
            }] : []
          }
        : { message: emailQuery };

      const result = await axios.post<any>(endpoint, requestBody);

      if ((result.data.success && result.data.response) || result.data.response) {
        const responseText = result.data.response || result.data.result;
        
        const newCard = {
          id: `email-${Date.now()}`,
          query: query,
          response: responseText,
          emailSent: true,
          position: {
            x: Math.random() * (window.innerWidth - 400),
            y: Math.random() * (window.innerHeight - 300) + 100
          }
        };
        
        setResponseCards(prev => [...prev, newCard]);
        setQuery('');
      } else {
        setError(result.data.error || 'Failed to send email');
      }
    } catch (err: any) {
      console.error('Error sending email:', err);
      setError(err.response?.data?.error || 'Failed to send email');
    } finally {
      setLoading(false);
    }
  };

  const handleCardDragEnd = (cardId: string, newPosition: Position) => {
    setResponseCards(prev => 
      prev.map(card => 
        card.id === cardId ? { ...card, position: newPosition } : card
      )
    );
  };

  const handleDeleteCard = (cardId: string) => {
    setResponseCards(prev => prev.filter(card => card.id !== cardId));
  };

  return (
    <div className="fixed inset-0 bg-white">
      {/* Query Input */}
      <div className="absolute top-0 left-0 right-0 z-20 bg-white p-4 shadow-sm">
        <div className="w-full max-w-none px-4">
          <div className="flex gap-4 mb-4">
            <input
              type="text"
              value={query}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
              placeholder="Type LLM Query"
              className="flex-1 px-4 py-3 bg-gray-200 rounded-lg text-gray-800 placeholder-gray-600"
            />
            <button
              onClick={handleSend}
              disabled={loading}
              className={`px-8 py-3 rounded-lg font-medium transition-colors ${
                loading 
                  ? 'bg-gray-400 text-gray-200 cursor-not-allowed' 
                  : 'bg-black text-white hover:bg-gray-800'
              }`}
            >
              {loading ? 'Sending...' : 'Send'}
            </button>
          </div>
          
          {/* Data Collection Controls */}
          <div className="flex items-center gap-4 mb-4">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={enableDataCollection}
                onChange={(e) => setEnableDataCollection(e.target.checked)}
                className="w-4 h-4"
              />
              <span className="text-sm text-gray-700">Enable Data Collection</span>
            </label>
            
            {enableDataCollection && (
              <input
                type="text"
                value={dataCollectionUrl}
                onChange={(e) => setDataCollectionUrl(e.target.value)}
                placeholder="Enter URL for data collection (e.g., TikTok URL)"
                className="flex-1 px-3 py-2 bg-gray-100 rounded text-sm text-gray-800 placeholder-gray-500"
              />
            )}
          </div>
          
          {/* Action Buttons */}
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={handleGenerate3Perspectives}
              disabled={loading}
              className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                loading 
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              Generate 3 Perspectives
            </button>
            
            <button
              onClick={handleEmailToJustin}
              disabled={loading}
              className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                loading 
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                  : 'bg-green-600 text-white hover:bg-green-700'
              }`}
            >
              Email to Justin
            </button>
            
            {perspectives.map((perspective) => (
              <button
                key={perspective.key}
                onClick={() => handleGenerateFromSelected(perspective.key)}
                disabled={loading}
                className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                  loading 
                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                    : 'bg-purple-600 text-white hover:bg-purple-700'
                }`}
              >
                {perspective.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div className="absolute top-32 left-4 right-4 z-30">
          <div className="max-w-4xl mx-auto">
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-700 font-medium">Error:</p>
              <p className="text-red-600">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Movable Response Cards */}
      <div className="absolute inset-0 pt-32">
        {responseCards.map((card) => (
          <DraggableCard 
            key={card.id}
            version={card.id} 
            position={card.position} 
            onDragEnd={handleCardDragEnd}
          >
            <div className="relative">
              <button
                onClick={() => handleDeleteCard(card.id)}
                className="absolute top-0 right-0 text-gray-400 hover:text-red-500 text-xl font-bold"
                title="Delete card"
              >
                ×
              </button>
              
              {/* Perspective and Email Status */}
              <div className="flex gap-2 mb-3 pr-6">
                {card.perspective && (
                  <span className="px-2 py-1 bg-purple-100 text-purple-700 text-xs rounded-full">
                    {card.perspective}
                  </span>
                )}
                {card.emailSent && (
                  <span className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded-full">
                    ✉️ Emailed to Justin
                  </span>
                )}
              </div>
              
              <h3 className="font-semibold text-gray-900 mb-3">Query:</h3>
              <p className="text-sm text-blue-700 mb-4 italic">"{card.query}"</p>
              <h4 className="font-semibold text-gray-900 mb-2">Claude's Response:</h4>
              <div className="max-h-64 overflow-y-auto">
                <pre className="whitespace-pre-wrap text-gray-700 text-sm leading-relaxed">
                  {card.response}
                </pre>
              </div>
            </div>
          </DraggableCard>
        ))}
      </div>
    </div>
  );
};

export default VersionComparisonTool;