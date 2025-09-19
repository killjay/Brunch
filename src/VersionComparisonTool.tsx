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

interface ConnectionLineProps {
  startPos: Position;
  endPos: Position;
  zoomLevel: number;
  connectionType?: 'single' | 'multi';
}

const ConnectionLine: React.FC<ConnectionLineProps> = ({ startPos, endPos, zoomLevel, connectionType = 'single' }) => {
  // Connect from bottom of search bar in parent card to top of child card
  const startX = startPos.x + 200; // Center of parent card (400px width / 2)
  const startY = startPos.y + 320; // Bottom of search bar area in parent card (approximate)
  const endX = endPos.x + 200; // Center of child card
  const endY = endPos.y; // Top of child card
  
  // Calculate control points for a smooth curved line that follows card movement
  const deltaY = endY - startY;
  const controlOffset = Math.max(Math.abs(deltaY) * 0.4, 60); // Minimum curve for readability
  const controlPoint1X = startX;
  const controlPoint1Y = startY + controlOffset;
  const controlPoint2X = endX;
  const controlPoint2Y = endY - controlOffset;
  
  const pathData = `M ${startX} ${startY} C ${controlPoint1X} ${controlPoint1Y}, ${controlPoint2X} ${controlPoint2Y}, ${endX} ${endY}`;
  
  // Different styles for single vs multi-parent connections
  const isMultiConnection = connectionType === 'multi';
  const strokeColor = isMultiConnection ? '#10b981' : '#3b82f6'; // Green for multi, blue for single
  const strokeWidth = Math.max(isMultiConnection ? 3 / zoomLevel : 2 / zoomLevel, 0.5);
  const dashArray = isMultiConnection ? `${6 / zoomLevel},${3 / zoomLevel}` : `${4 / zoomLevel},${4 / zoomLevel}`;
  const arrowMarker = isMultiConnection ? 'url(#arrowhead-multi)' : 'url(#arrowhead)';
  
  return (
    <path
      d={pathData}
      stroke={strokeColor}
      strokeWidth={strokeWidth}
      fill="none"
      strokeDasharray={dashArray}
      opacity={0.8}
      className="pointer-events-none"
      markerEnd={arrowMarker}
    />
  );
};

interface ClaudeResponse {
  success: boolean;
  response?: string;
  error?: string;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
  hasEmailCalendarData?: boolean;
  isFollowUp?: boolean;
}

// Branch interfaces based on specification
interface BranchSummary {
  title: string;
  one_line: string;
  steps?: string[];
  tags?: string[];
}

interface Branch {
  id: string;
  chat_id: string;
  user_id: string;
  text: string;
  summary?: BranchSummary;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'revoked';
  parent_id?: string;
  provenance: string[]; // Array of contributing branch IDs
  created_at: number;
  updated_at: number;
  result_ref?: string;
  position: Position;
  queryNumber: number;
  error?: string;
}

interface Connection {
  id: string;
  user_id: string;
  selected_branch_ids: string[];
  created_at: number;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'revoked';
  result_branch_ids: string[];
  revoked_by?: string;
  revoked_at?: number;
  reason?: string;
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
  const [branches, setBranches] = useState<Branch[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [queryCounter, setQueryCounter] = useState<number>(0);
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    cardId: string;
  }>({ visible: false, x: 0, y: 0, cardId: '' });
  const [selectedQueries, setSelectedQueries] = useState<{[cardId: string]: boolean}>({});
  const [enableDataCollection, setEnableDataCollection] = useState<boolean>(false);
  const [dataCollectionUrl, setDataCollectionUrl] = useState<string>('');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleSend = async () => {
    if (!query.trim()) {
      setError('Please enter a query');
      return;
    }

    setLoading(true);
    setError('');

    // Create multiple branches for different perspectives (3 branches)
    const numberOfPerspectives = 3;
    const newBranches: Branch[] = [];
    
    for (let i = 0; i < numberOfPerspectives; i++) {
      const nextQueryNumber = queryCounter + i + 1;
      
      const newBranch: Branch = {
        id: `branch-${Date.now()}-${i}`,
        chat_id: 'main-chat',
        user_id: 'current-user',
        text: query,
        status: 'queued',
        provenance: [],
        created_at: Date.now(),
        updated_at: Date.now(),
        position: {
          x: Math.random() * (window.innerWidth - 400),
          y: Math.random() * (window.innerHeight - 300) + 100
        },
        queryNumber: nextQueryNumber
      };
      
      newBranches.push(newBranch);
    }

    // Update counter and add all branches
    setQueryCounter(prev => prev + numberOfPerspectives);
    setBranches(prev => [...prev, ...newBranches]);
    setQuery(''); // Clear input

    // Process each branch with different perspectives
    const perspectives = [
      "analytical and logical",
      "creative and innovative", 
      "practical and actionable"
    ];

    const perspectivePrompts = [
      `Analyze this from an analytical and logical perspective. Break down the problem systematically and provide evidence-based reasoning: ${query}`,
      `Approach this from a creative and innovative angle. Think outside the box and explore unconventional solutions: ${query}`,
      `Focus on practical and actionable advice. Provide concrete steps and real-world implementation strategies: ${query}`
    ];

    // Process all branches concurrently
    const processingPromises = newBranches.map(async (branch, index) => {
      try {
        // Update status to running
        setBranches(prev => prev.map(b => 
          b.id === branch.id 
            ? { ...b, status: 'running' as const, updated_at: Date.now() }
            : b
        ));

        const result = await axios.post<ClaudeResponse>('http://localhost:3001/api/claude', {
          message: perspectivePrompts[index]
        });

        if (result.data.success && result.data.response) {
          // Parse response to create summary
          const summary: BranchSummary = {
            title: `${perspectives[index].charAt(0).toUpperCase() + perspectives[index].slice(1)} Perspective`,
            one_line: `${perspectives[index]} approach to: ${query.length > 30 ? `${query.substring(0, 30)}...` : query}`,
            steps: result.data.response.split('\n').filter(line => line.trim())
          };

          // Update branch with completed status
          setBranches(prev => prev.map(b => 
            b.id === branch.id 
              ? { 
                  ...b, 
                  status: 'completed' as const, 
                  summary,
                  updated_at: Date.now()
                }
              : b
          ));
        } else {
          // Update branch with failed status
          setBranches(prev => prev.map(b => 
            b.id === branch.id 
              ? { 
                  ...b, 
                  status: 'failed' as const, 
                  error: result.data.error || 'Failed to get response',
                  updated_at: Date.now()
                }
              : b
          ));
        }
      } catch (err: any) {
        console.error(`Error calling Claude API for perspective ${index}:`, err);
        
        // Update branch with failed status
        setBranches(prev => prev.map(b => 
          b.id === branch.id 
            ? { 
                ...b, 
                status: 'failed' as const, 
                error: err.response?.data?.error || 'Failed to connect to server',
                updated_at: Date.now()
              }
            : b
        ));
      }
    });

    try {
      await Promise.all(processingPromises);
    } catch (err: any) {
      console.error('Error processing perspectives:', err);
      setError('Some perspectives failed to generate');
    } finally {
      setLoading(false);
    }
  };

  const handleCardDragEnd = (cardId: string, newPosition: Position) => {
    setBranches(prev => 
      prev.map(branch => 
        branch.id === cardId ? { ...branch, position: newPosition, updated_at: Date.now() } : branch
      )
    );
  };

  const handleDeleteCard = (cardId: string) => {
    setBranches(prev => prev.filter(branch => branch.id !== cardId));
  };

  const handleExpandBranch = async (parentBranchId: string) => {
    const parentBranch = branches.find(b => b.id === parentBranchId);
    if (!parentBranch || !parentBranch.summary) {
      setError('Cannot expand this branch');
      return;
    }

    setLoading(true);
    setError('');

    // Create 5 child branches for detailed exploration
    const numberOfChildren = 5;
    const childBranches: Branch[] = [];
    
    for (let i = 0; i < numberOfChildren; i++) {
      const nextQueryNumber = queryCounter + i + 1;
      
      const childBranch: Branch = {
        id: `child-${Date.now()}-${i}`,
        chat_id: parentBranch.chat_id,
        user_id: parentBranch.user_id,
        text: `${parentBranch.text} (${parentBranch.summary.title} - Detail ${i + 1})`,
        status: 'queued',
        provenance: [parentBranchId], // Track parent
        parent_id: parentBranchId,
        created_at: Date.now(),
        updated_at: Date.now(),
        position: {
          x: Math.random() * (window.innerWidth - 400),
          y: Math.random() * (window.innerHeight - 300) + 100
        },
        queryNumber: nextQueryNumber
      };
      
      childBranches.push(childBranch);
    }

    // Update counter and add all child branches
    setQueryCounter(prev => prev + numberOfChildren);
    setBranches(prev => [...prev, ...childBranches]);

    // Create specific detailed prompts based on parent perspective
    let basePrompt = "";
    let detailAspects: string[] = [];

    if (parentBranch.summary?.title.includes('Analytical')) {
      basePrompt = `From an analytical and logical perspective, provide detailed analysis of: ${parentBranch.text}`;
      detailAspects = [
        "statistical data and research findings",
        "cause-and-effect relationships and logical frameworks", 
        "risk assessment and probability analysis",
        "systematic methodology and step-by-step processes",
        "evidence-based conclusions and scientific backing"
      ];
    } else if (parentBranch.summary?.title.includes('Creative')) {
      basePrompt = `From a creative and innovative perspective, explore different aspects of: ${parentBranch.text}`;
      detailAspects = [
        "unconventional and out-of-the-box solutions",
        "artistic and design-thinking approaches",
        "innovative tools and emerging technologies",
        "inspirational examples and creative case studies", 
        "experimental methods and prototype ideas"
      ];
    } else if (parentBranch.summary?.title.includes('Practical')) {
      basePrompt = `From a practical and actionable perspective, provide specific guidance for: ${parentBranch.text}`;
      detailAspects = [
        "immediate action steps and quick wins",
        "tools, resources, and implementation strategies",
        "common obstacles and how to overcome them",
        "budget considerations and cost-effective approaches",
        "timeline planning and milestone tracking"
      ];
    } else {
      // Default aspects for any other type
      basePrompt = `Provide detailed analysis of: ${parentBranch.text}`;
      detailAspects = [
        "core concepts and fundamental principles",
        "practical applications and real-world examples",
        "potential challenges and solutions",
        "best practices and recommendations",
        "future considerations and next steps"
      ];
    }

    // Process all child branches concurrently with specific detailed prompts
    const processingPromises = childBranches.map(async (branch, index) => {
      try {
        // Update status to running
        setBranches(prev => prev.map(b => 
          b.id === branch.id 
            ? { ...b, status: 'running' as const, updated_at: Date.now() }
            : b
        ));

        const detailedPrompt = `${basePrompt}\n\nFocus specifically on: ${detailAspects[index]}\n\nProvide detailed, specific, and actionable information about this aspect.`;

        const result = await axios.post<ClaudeResponse>('http://localhost:3001/api/claude', {
          message: detailedPrompt
        });

        if (result.data.success && result.data.response) {
          // Parse response to create summary
          const summary: BranchSummary = {
            title: `${detailAspects[index].charAt(0).toUpperCase() + detailAspects[index].slice(1)}`,
            one_line: `Detailed ${parentBranch.summary?.title?.toLowerCase() || 'analysis'} focus on ${detailAspects[index]}`,
            steps: result.data.response.split('\n').filter(line => line.trim())
          };

          // Update branch with completed status
          setBranches(prev => prev.map(b => 
            b.id === branch.id 
              ? { 
                  ...b, 
                  status: 'completed' as const, 
                  summary,
                  updated_at: Date.now()
                }
              : b
          ));
        } else {
          // Update branch with failed status
          setBranches(prev => prev.map(b => 
            b.id === branch.id 
              ? { 
                  ...b, 
                  status: 'failed' as const, 
                  error: result.data.error || 'Failed to get detailed response',
                  updated_at: Date.now()
                }
              : b
          ));
        }
      } catch (err: any) {
        console.error(`Error calling Claude API for child branch ${index}:`, err);
        
        // Update branch with failed status
        setBranches(prev => prev.map(b => 
          b.id === branch.id 
            ? { 
                ...b, 
                status: 'failed' as const, 
                error: err.response?.data?.error || 'Failed to connect to server',
                updated_at: Date.now()
              }
            : b
        ));
      }
    });

    try {
      await Promise.all(processingPromises);
    } catch (err: any) {
      console.error('Error processing child branches:', err);
      setError('Some detailed branches failed to generate');
    } finally {
      setLoading(false);
    }
  };

  const handleBranchQuery = async (parentBranchId: string, query: string) => {
    const parentBranch = branches.find(b => b.id === parentBranchId);
    if (!parentBranch) {
      setError('Parent branch not found');
      return;
    }

    setLoading(true);
    setError('');

    // Create 3 perspective-based child branches
    const perspectives = [
      {
        type: 'Analytical',
        prompt: `From an analytical and logical perspective, provide detailed analysis of: ${query}`,
        color: 'purple'
      },
      {
        type: 'Creative', 
        prompt: `From a creative and innovative perspective, explore different aspects of: ${query}`,
        color: 'orange'
      },
      {
        type: 'Practical',
        prompt: `From a practical and actionable perspective, provide specific guidance for: ${query}`,
        color: 'green'
      }
    ];

    const childBranches: Branch[] = [];
    
    for (let i = 0; i < perspectives.length; i++) {
      const nextQueryNumber = queryCounter + i + 1;
      
      const childBranch: Branch = {
        id: `perspective-${Date.now()}-${i}`,
        chat_id: parentBranch.chat_id,
        user_id: parentBranch.user_id,
        text: query,
        status: 'running',
        provenance: [parentBranchId],
        parent_id: parentBranchId,
        created_at: Date.now(),
        updated_at: Date.now(),
        position: {
          x: Math.random() * (window.innerWidth - 400),
          y: Math.random() * (window.innerHeight - 300) + 100
        },
        queryNumber: nextQueryNumber
      };
      
      childBranches.push(childBranch);
    }

    // Update counter and add all child branches
    setQueryCounter(prev => prev + perspectives.length);
    setBranches(prev => [...prev, ...childBranches]);

    // Process all perspective branches concurrently
    const processingPromises = childBranches.map(async (branch, index) => {
      try {
        // Build comprehensive context data for Claude with perspective-specific prompting
        const contextPrompt = {
          message: perspectives[index].prompt,
          parentContext: parentBranch.text,
          parentSummary: parentBranch.summary ? `${parentBranch.summary.title}: ${parentBranch.summary.one_line}` : null,
          parentContent: parentBranch.summary?.steps || []
        };

        const result = await axios.post<ClaudeResponse>('http://localhost:3001/api/claude/follow-up', contextPrompt);

        if (result.data.success && result.data.response) {
          // Parse response to create summary with perspective-specific title
          const summary: BranchSummary = {
            title: `${perspectives[index].type}: ${query.substring(0, 40)}${query.length > 40 ? '...' : ''}`,
            one_line: `${perspectives[index].type.toLowerCase()} perspective on "${query}" building on ${parentBranch.summary?.title || 'previous discussion'}`,
            steps: result.data.response.split('\n').filter(line => line.trim())
          };

          // Update branch with completed status
          setBranches(prev => prev.map(b => 
            b.id === branch.id 
              ? { 
                  ...b, 
                  status: 'completed' as const, 
                  summary,
                  updated_at: Date.now()
                }
              : b
          ));
        } else {
          // Update branch with failed status
          setBranches(prev => prev.map(b => 
            b.id === branch.id 
              ? { 
                  ...b, 
                  status: 'failed' as const, 
                  error: result.data.error || 'Failed to get response',
                  updated_at: Date.now()
                }
              : b
          ));
        }
      } catch (err: any) {
        console.error(`Error calling Claude API for perspective branch ${index}:`, err);
        
        // Update branch with failed status
        setBranches(prev => prev.map(b => 
          b.id === branch.id 
            ? { 
                ...b, 
                status: 'failed' as const, 
                error: err.response?.data?.error || 'Failed to connect to server',
                updated_at: Date.now()
              }
            : b
        ));
      }
    });

    try {
      await Promise.all(processingPromises);
    } catch (err: any) {
      console.error('Error processing perspective branches:', err);
      setError('Some perspective branches failed to generate');
    } finally {
      setLoading(false);
    }
  };

  const handleRevokeConnection = (branchId: string) => {
    const branch = branches.find(b => b.id === branchId);
    if (!branch || !branch.parent_id) return;

    // Find the connection
    const connection = connections.find(c => c.id === branch.parent_id);
    if (!connection || connection.status === 'revoked') return;

    // Soft revoke: update connection status
    setConnections(prev => prev.map(conn => 
      conn.id === connection.id 
        ? { 
            ...conn, 
            status: 'revoked' as const,
            revoked_by: 'current-user',
            revoked_at: Date.now(),
            reason: 'User requested disconnect'
          }
        : conn
    ));

    // Update all result branches from this connection
    setBranches(prev => prev.map(branch => 
      connection.result_branch_ids.includes(branch.id)
        ? { 
            ...branch, 
            status: 'revoked' as const,
            updated_at: Date.now()
          }
        : branch
    ));
  };

  const handleRestoreConnection = (branchId: string) => {
    const branch = branches.find(b => b.id === branchId);
    if (!branch || !branch.parent_id) return;

    const connection = connections.find(c => c.id === branch.parent_id);
    if (!connection || connection.status !== 'revoked') return;

    // Restore connection
    setConnections(prev => prev.map(conn => 
      conn.id === connection.id 
        ? { 
            ...conn, 
            status: 'completed' as const,
            revoked_by: undefined,
            revoked_at: undefined,
            reason: undefined
          }
        : conn
    ));

    // Restore all result branches
    setBranches(prev => prev.map(branch => 
      connection.result_branch_ids.includes(branch.id)
        ? { 
            ...branch, 
            status: 'completed' as const,
            updated_at: Date.now()
          }
        : branch
    ));
  };

  const handleDataCollection = async (branchId: string, action: 'scrape' | 'enhanced-query') => {
    const urlInput = document.getElementById(`scrape-url-${branchId}`) as HTMLInputElement;
    const serviceSelect = document.getElementById(`scrape-service-${branchId}`) as HTMLSelectElement;
    
    if (!urlInput.value.trim()) {
      alert('Please enter a URL to scrape');
      return;
    }

    const url = urlInput.value.trim();
    const selectedService = serviceSelect.value;
    
    try {
      if (action === 'scrape') {
        // Direct scraping - create new branch with scraped data
        const scrapingBranch: Branch = {
          id: `scraping-${Date.now()}`,
          chat_id: 'current-chat',
          user_id: 'current-user',
          text: `Scraping data from: ${url}`,
          status: 'running',
          created_at: Date.now(),
          updated_at: Date.now(),
          queryNumber: queryCounter + 1,
          position: {
            x: Math.random() * (window.innerWidth - 400),
            y: Math.random() * (window.innerHeight - 300) + 100
          },
          provenance: [branchId],
          parent_id: branchId
        };

        setBranches(prev => [...prev, scrapingBranch]);
        setQueryCounter(prev => prev + 1);

        // Execute scraping request
        const result = await executeScrapingRequest(url, selectedService);
        
        if (result.success) {
          // Update branch with scraped data
          setBranches(prev => prev.map(b => 
            b.id === scrapingBranch.id 
              ? {
                  ...b,
                  status: 'completed' as const,
                  summary: {
                    title: `Scraped data from ${new URL(url).hostname}`,
                    one_line: `Data collection completed using ${result.source}`,
                    steps: [
                      `🌐 URL: ${url}`,
                      `🔧 Service: ${result.source}`,
                      `📊 Data Points: ${JSON.stringify(result.data).length} characters`,
                      `⏰ Timestamp: ${new Date().toISOString()}`,
                      '',
                      '📋 RAW DATA:',
                      JSON.stringify(result.data, null, 2)
                    ]
                  },
                  updated_at: Date.now()
                }
              : b
          ));
        } else {
          // Update branch with error
          setBranches(prev => prev.map(b => 
            b.id === scrapingBranch.id 
              ? {
                  ...b,
                  status: 'failed' as const,
                  error: result.error || 'Scraping failed',
                  updated_at: Date.now()
                }
              : b
          ));
        }
        
      } else if (action === 'enhanced-query') {
        // Enhanced query - scrape first, then ask Claude with context
        const queryInput = document.querySelector(`[data-card-id="${branchId}"] input[placeholder*="Ask follow-up"]`) as HTMLInputElement;
        
        if (!queryInput?.value.trim()) {
          alert('Please enter a question in the query box first');
          return;
        }

        const userQuestion = queryInput.value.trim();
        queryInput.value = '';

        // Create enhanced query request
        const scrapingRequests = [{
          url,
          service: selectedService.startsWith('apify') ? 'apify' : 'brightdata',
          type: selectedService.replace(/^(apify|bright)-/, ''),
          options: {}
        }];

        // Send enhanced request to Claude
        const response = await axios.post('http://localhost:3001/api/claude/with-data', {
          message: `${userQuestion}\n\nPlease use the scraped data from ${url} to provide a comprehensive answer.`,
          scrapingRequests
        });

        if (response.data.response) {
          // Create new branch with enhanced response
          const enhancedBranch: Branch = {
            id: `enhanced-${Date.now()}`,
            chat_id: 'current-chat',
            user_id: 'current-user',
            text: userQuestion,
            status: 'completed',
            created_at: Date.now(),
            updated_at: Date.now(),
            queryNumber: queryCounter + 1,
            position: {
              x: Math.random() * (window.innerWidth - 400),
              y: Math.random() * (window.innerHeight - 300) + 100
            },
            provenance: [branchId],
            parent_id: branchId,
            summary: {
              title: `Enhanced query with real-time data`,
              one_line: `AI analysis enhanced with data from ${new URL(url).hostname}`,
              steps: [
                `🤖 AI Response with Real-time Data:`,
                '',
                response.data.response,
                '',
                '📊 Data Sources Used:',
                ...response.data.scrapedData.map((data: any) => 
                  `• ${data.url} (${data.service})`
                )
              ]
            }
          };

          setBranches(prev => [...prev, enhancedBranch]);
          setQueryCounter(prev => prev + 1);
        }
      }
      
      // Clear input
      urlInput.value = '';
      
    } catch (error) {
      console.error('Data collection error:', error);
      alert('Data collection failed. Please try again.');
    }
  };

  const executeScrapingRequest = async (url: string, service: string) => {
    const isApify = service.startsWith('apify');
    const endpoint = isApify ? '/api/scrape/apify' : '/api/scrape/brightdata';
    const type = service.replace(/^(apify|bright)-/, '');
    
    const response = await axios.post(`http://localhost:3001${endpoint}`, {
      url,
      type: type === 'auto' ? 'auto' : type,
      options: {}
    });

    return response.data;
  };

  const handleRightClick = (e: React.MouseEvent, cardId: string) => {
    e.preventDefault();
    setContextMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      cardId: cardId
    });
    // Initialize selected queries with the right-clicked card
    setSelectedQueries({ [cardId]: true });
  };

  const handleCloseContextMenu = () => {
    setContextMenu({ visible: false, x: 0, y: 0, cardId: '' });
    setSelectedQueries({});
  };

  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 0.2, 3)); // Max zoom 3x
  };

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 0.2, 0.3)); // Min zoom 0.3x
  };

  const handleResetZoom = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };

  // Handle wheel events with non-passive listener to allow preventDefault
  React.useEffect(() => {
    const handleWheelCapture = (e: Event) => {
      const wheelEvent = e as WheelEvent;
      if (wheelEvent.ctrlKey) {
        e.preventDefault();
        const delta = wheelEvent.deltaY > 0 ? -0.1 : 0.1;
        setZoomLevel(prev => Math.max(0.3, Math.min(3, prev + delta)));
      }
    };

    const container = document.querySelector('.zoom-container');
    if (container) {
      container.addEventListener('wheel', handleWheelCapture, { passive: false });
      return () => container.removeEventListener('wheel', handleWheelCapture);
    }
  }, []);

  // Keyboard shortcuts for zoom
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          handleZoomIn();
        } else if (e.key === '-') {
          e.preventDefault();
          handleZoomOut();
        } else if (e.key === '0') {
          e.preventDefault();
          handleResetZoom();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleQuerySelect = (cardId: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    
    // Don't allow deselection of the originally right-clicked card
    if (cardId === contextMenu.cardId && selectedQueries[cardId]) {
      return; // Prevent deselection of the origin card
    }
    
    // Toggle selection for other cards
    setSelectedQueries(prev => ({
      ...prev,
      [cardId]: !prev[cardId]
    }));
  };

  const handleGenerateFromSelected = async () => {
    const selectedBranchIds = Object.keys(selectedQueries).filter(id => selectedQueries[id]);
    
    if (selectedBranchIds.length === 0) {
      setError('No queries selected');
      return;
    }

    // Create a Connection record
    const connectionId = `conn-${Date.now()}`;
    const newConnection: Connection = {
      id: connectionId,
      user_id: 'current-user',
      selected_branch_ids: selectedBranchIds,
      created_at: Date.now(),
      status: 'queued',
      result_branch_ids: []
    };

    setConnections(prev => [...prev, newConnection]);

    // Collect content from selected branches
    const selectedBranches = branches.filter(branch => selectedBranchIds.includes(branch.id));
    const combinedContent = selectedBranches.map(branch => 
      `Query #${branch.queryNumber}: ${branch.text}\n\nClaude's Response:\n${branch.summary?.steps?.join('\n') || 'No response available'}`
    ).join('\n\n---\n\n');

    // Define the three perspectives
    const perspectives = [
      {
        name: 'Analytical',
        prompt: `Based on the following previous queries and responses, please provide a detailed analytical perspective focusing on data, patterns, logical connections, and systematic analysis:\n\n${combinedContent}\n\nFocus on: logical reasoning, data patterns, cause-and-effect relationships, systematic breakdown of information, and evidence-based conclusions.`
      },
      {
        name: 'Creative',
        prompt: `Based on the following previous queries and responses, please provide a creative perspective focusing on innovative ideas, alternative approaches, and imaginative solutions:\n\n${combinedContent}\n\nFocus on: innovative solutions, creative connections, alternative viewpoints, imaginative approaches, and thinking outside the box.`
      },
      {
        name: 'Practical',
        prompt: `Based on the following previous queries and responses, please provide a practical perspective focusing on actionable steps, real-world implementation, and pragmatic solutions:\n\n${combinedContent}\n\nFocus on: actionable steps, implementation strategies, practical considerations, real-world applications, and feasible solutions.`
      }
    ];

    setLoading(true);
    setError('');
    handleCloseContextMenu();

    // Update connection status to running
    setConnections(prev => prev.map(conn => 
      conn.id === connectionId 
        ? { ...conn, status: 'running' as const }
        : conn
    ));

    try {
      // Generate all three perspectives
      const perspectivePromises = perspectives.map(async (perspective, index) => {
        // Determine which endpoint to use based on data collection settings
        const endpoint = enableDataCollection && dataCollectionUrl 
          ? 'http://localhost:3001/api/claude/with-data'
          : 'http://localhost:3001/api/claude';

        const requestBody = enableDataCollection && dataCollectionUrl
          ? {
              message: perspective.prompt,
              scrapingRequests: [{
                url: dataCollectionUrl,
                service: 'apify',
                options: {}
              }]
            }
          : {
              message: perspective.prompt
            };

        const response = await axios.post<ClaudeResponse>(endpoint, requestBody);

        if (response.data.success && response.data.response) {
          const newQueryNumber = queryCounter + index + 1;
          
          const resultBranch: Branch = {
            id: `generated-${perspective.name.toLowerCase()}-${Date.now()}-${index}`,
            chat_id: 'main-chat',
            user_id: 'current-user',
            text: `${perspective.name} perspective from ${selectedBranches.length} selected queries`,
            summary: {
              title: `${perspective.name} Analysis of ${selectedBranches.length} queries`,
              one_line: `${perspective.name} perspective on queries: ${selectedBranches.map(b => b.queryNumber).join(', ')}`,
              steps: response.data.response.split('\n').filter(line => line.trim())
            },
            status: 'completed',
            // For multi-parent branches, use provenance instead of parent_id
            provenance: selectedBranchIds, // Track all source branches for connection lines
            created_at: Date.now(),
            updated_at: Date.now(),
            position: { 
              x: Math.random() * (window.innerWidth - 400), 
              y: Math.random() * (window.innerHeight - 300) 
            },
            queryNumber: newQueryNumber
          };

          return resultBranch;
        }
        
        throw new Error(`Failed to generate ${perspective.name} perspective`);
      });

      // Wait for all perspectives to complete
      const resultBranches = await Promise.all(perspectivePromises);
      
      // Update query counter for all generated branches
      setQueryCounter(prev => prev + 3);

      // Add all result branches
      setBranches(prev => [...prev, ...resultBranches]);

      // Update connection with all results
      setConnections(prev => prev.map(conn => 
        conn.id === connectionId 
          ? { 
              ...conn, 
              status: 'completed' as const, 
              result_branch_ids: resultBranches.map(branch => branch.id)
            }
          : conn
      ));

    } catch (error) {
      console.error('Error generating perspectives from selected:', error);
      
      // Update connection as failed
      setConnections(prev => prev.map(conn => 
        conn.id === connectionId 
          ? { ...conn, status: 'failed' as const }
          : conn
      ));
      setError('Error generating perspective responses from selected queries');
    } finally {
      setLoading(false);
    }
  };

  // Close context menu when clicking outside
  React.useEffect(() => {
    const handleClickOutside = () => {
      if (contextMenu.visible) {
        handleCloseContextMenu();
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [contextMenu.visible]);

  return (
    <div className="fixed inset-0 bg-white">
      {/* Query Input */}
      <div className="absolute top-0 left-0 right-0 z-20 bg-white p-4 shadow-sm">
        <div className="w-full max-w-none px-4">
          <div className="flex gap-4">
            <input
              type="text"
              value={query}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
              placeholder="Ask anything - get 3 different perspectives"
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
              {loading ? 'Generating 3 Perspectives...' : 'Generate 3 Perspectives'}
            </button>
          </div>
        </div>
      </div>

      {/* Zoom Controls */}
      <div className="absolute top-20 right-4 z-30 bg-white border border-gray-300 rounded-lg p-2 shadow-lg">
        <div className="flex flex-col gap-2">
          <button
            onClick={handleZoomIn}
            className="p-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
            title="Zoom In (Ctrl + Plus or Mouse Wheel)"
          >
            🔍+
          </button>
          <button
            onClick={handleZoomOut}
            className="p-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
            title="Zoom Out (Ctrl + Minus or Mouse Wheel)"
          >
            🔍-
          </button>
          <button
            onClick={handleResetZoom}
            className="p-2 bg-gray-500 text-white rounded hover:bg-gray-600 transition-colors"
            title="Reset Zoom (Ctrl + 0)"
          >
            ⌂
          </button>
          <div className="text-xs text-center text-gray-600 px-1">
            {Math.round(zoomLevel * 100)}%
          </div>
        </div>
      </div>

      {/* Response Area */}
      <div className="absolute inset-0 pt-24 p-4">
        <div className="max-w-4xl mx-auto">
          {error && (
            <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-700 font-medium">Error:</p>
              <p className="text-red-600">{error}</p>
            </div>
          )}
        </div>
      </div>

      {/* Movable Response Cards */}
      <div 
        className="absolute inset-0 pt-20 overflow-hidden zoom-container"
      >
        <div 
          className="w-full h-full"
          style={{
            transform: `scale(${zoomLevel}) translate(${panOffset.x}px, ${panOffset.y}px)`,
            transformOrigin: '0 0',
            transition: 'transform 0.1s ease-out'
          }}
        >
          {/* Connection Lines SVG */}
          <svg 
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{ zIndex: 1 }}
          >
            {/* Arrow marker definitions */}
            <defs>
              {/* Single parent connection arrow (blue) */}
              <marker
                id="arrowhead"
                markerWidth="10"
                markerHeight="7"
                refX="9"
                refY="3.5"
                orient="auto"
              >
                <polygon
                  points="0 0, 10 3.5, 0 7"
                  fill="#3b82f6"
                  opacity={0.8}
                />
              </marker>
              
              {/* Multi-parent connection arrow (green) */}
              <marker
                id="arrowhead-multi"
                markerWidth="12"
                markerHeight="8"
                refX="11"
                refY="4"
                orient="auto"
              >
                <polygon
                  points="0 0, 12 4, 0 8"
                  fill="#10b981"
                  opacity={0.8}
                />
              </marker>
            </defs>
            
            {/* Render connections for regular parent-child relationships (single parent) */}
            {branches
              .filter(branch => branch.parent_id && (!branch.provenance || branch.provenance.length <= 1))
              .map(childBranch => {
                const parentBranch = branches.find(b => b.id === childBranch.parent_id);
                if (!parentBranch) return null;
                
                return (
                  <ConnectionLine
                    key={`connection-${childBranch.id}-${parentBranch.id}`}
                    startPos={parentBranch.position}
                    endPos={childBranch.position}
                    zoomLevel={zoomLevel}
                    connectionType="single"
                  />
                );
              })
            }
            
            {/* Render connections for multi-parent branches (generated from selected queries) */}
            {branches
              .filter(branch => branch.provenance && branch.provenance.length > 1)
              .map(childBranch => {
                return childBranch.provenance.map((parentId: string) => {
                  const parentBranch = branches.find(b => b.id === parentId);
                  if (!parentBranch) return null;
                  
                  return (
                    <ConnectionLine
                      key={`multi-connection-${childBranch.id}-${parentId}`}
                      startPos={parentBranch.position}
                      endPos={childBranch.position}
                      zoomLevel={zoomLevel}
                      connectionType="multi"
                    />
                  );
                });
              }).flat().filter(Boolean)
            }
          </svg>
          
          {branches.map((branch) => (
            <DraggableCard 
              key={branch.id}
              version={branch.id} 
              position={branch.position} 
              onDragEnd={handleCardDragEnd}
            >
            <div 
              className={`relative ${branch.status === 'revoked' ? 'opacity-60 bg-gray-50' : ''}`}
              data-card-id={branch.id}
              onContextMenu={(e) => handleRightClick(e, branch.id)}
            >
              <div className="absolute top-0 right-0 flex gap-1">
                <button
                  onClick={() => handleDeleteCard(branch.id)}
                  className="text-gray-400 hover:text-red-500 text-xl font-bold"
                  title="Delete card"
                >
                  ×
                </button>
                {branch.status === 'completed' && branch.summary && !branch.parent_id && (
                  <button
                    onClick={() => handleExpandBranch(branch.id)}
                    className="text-blue-500 hover:text-blue-700 text-sm font-medium px-1"
                    title="Expand to 5 detailed branches"
                  >
                    📊
                  </button>
                )}
              </div>
              
              {/* Connection controls for generated branches */}
              {branch.parent_id && (
                <div className="absolute top-0 right-8 flex gap-1">
                  {branch.status === 'revoked' ? (
                    <button
                      onClick={() => handleRestoreConnection(branch.id)}
                      className="text-green-500 hover:text-green-700 text-sm font-medium"
                      title="Restore connection"
                    >
                      ↻
                    </button>
                  ) : (
                    <button
                      onClick={() => handleRevokeConnection(branch.id)}
                      className="text-orange-500 hover:text-orange-700 text-sm font-medium"
                      title="Disconnect from source"
                    >
                      🔗⚡
                    </button>
                  )}
                </div>
              )}
              
              {/* Status Badge */}
              <div className={`inline-block px-2 py-1 rounded-full text-xs font-medium mb-2 ${
                branch.status === 'completed' ? 'bg-green-100 text-green-800' :
                branch.status === 'running' ? 'bg-blue-100 text-blue-800' :
                branch.status === 'queued' ? 'bg-yellow-100 text-yellow-800' :
                branch.status === 'failed' ? 'bg-red-100 text-red-800' :
                branch.status === 'revoked' ? 'bg-gray-100 text-gray-800' :
                'bg-gray-100 text-gray-800'
              }`}>
                {branch.status === 'revoked' ? 'DISCONNECTED' : branch.status.toUpperCase()}
              </div>
              
              {/* Revoked notice */}
              {branch.status === 'revoked' && (
                <div className="mb-2 p-2 bg-orange-50 border border-orange-200 rounded text-xs">
                  <p className="text-orange-700">
                    This connection has been revoked. Click ↻ to restore.
                  </p>
                </div>
              )}
              
              <h3 className="font-semibold text-gray-900 mb-3 pr-6">
                {branch.parent_id && '📋 '}
                {branch.summary?.title || `Query #${branch.queryNumber}`}
                {branch.provenance.length > 0 && (
                  <span 
                    className={`ml-2 text-xs font-medium ${
                      branch.provenance.length > 1 
                        ? 'text-green-600 bg-green-50 px-2 py-1 rounded-full' 
                        : 'text-blue-600'
                    }`} 
                    title={
                      branch.provenance.length > 1 
                        ? `Multi-parent: Connected from queries ${branch.provenance.map(id => {
                            const parentBranch = branches.find(b => b.id === id);
                            return parentBranch ? `#${parentBranch.queryNumber}` : id;
                          }).join(', ')}` 
                        : `Connected from: ${branch.provenance.join(', ')}`
                    }
                  >
                    {branch.provenance.length > 1 ? '🌐' : '🔗'} {branch.provenance.length}
                    {branch.provenance.length > 1 && ' parents'}
                  </span>
                )}
              </h3>
              
              <p className="text-sm text-blue-700 mb-4 italic">"{branch.text}"</p>
              
              {branch.summary && (
                <>
                  <div className="mb-2">
                    <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium ${
                      branch.summary.title.includes('Analytical') ? 'bg-purple-100 text-purple-800' :
                      branch.summary.title.includes('Creative') ? 'bg-orange-100 text-orange-800' :
                      branch.summary.title.includes('Practical') ? 'bg-green-100 text-green-800' :
                      'bg-blue-100 text-blue-800'
                    }`}>
                      {branch.summary.title}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 mb-3 italic">
                    {branch.summary.one_line}
                  </p>
                  <div className="max-h-64 overflow-y-auto">
                    <pre className="whitespace-pre-wrap text-gray-700 text-sm leading-relaxed">
                      {branch.summary.steps?.join('\n') || 'Processing...'}
                    </pre>
                  </div>
                </>
              )}
              
              {branch.status === 'failed' && branch.error && (
                <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded">
                  <p className="text-red-700 text-xs">Error: {branch.error}</p>
                </div>
              )}
              
              {/* Interactive Query Bar for completed branches */}
              {branch.status === 'completed' && branch.summary && (
                <div className="mt-4 pt-3 border-t border-gray-200">
                  <div className="mb-2 text-xs text-gray-500 flex items-center gap-1">
                    🧠 Context-aware: Will generate 3 perspectives based on "{branch.summary.title}"
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={`Ask follow-up question about "${branch.summary.title}"...`}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      onKeyPress={(e) => {
                        if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                          handleBranchQuery(branch.id, e.currentTarget.value.trim());
                          e.currentTarget.value = '';
                        }
                      }}
                    />
                    <button
                      className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors text-sm font-medium flex items-center gap-1"
                      onClick={(e) => {
                        const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                        if (input.value.trim()) {
                          handleBranchQuery(branch.id, input.value.trim());
                          input.value = '';
                        }
                      }}
                    >
                      📊 Ask 3
                    </button>
                  </div>
                  
                  {/* Data Collection Panel */}
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <details className="group">
                      <summary className="cursor-pointer text-xs text-gray-600 hover:text-gray-800 flex items-center gap-1">
                        🌐 Data Collection & Scraping
                        <span className="group-open:rotate-90 transition-transform">▶</span>
                      </summary>
                      <div className="mt-2 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="url"
                            placeholder="Enter URL to scrape..."
                            className="flex-1 px-2 py-1 border border-gray-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                            id={`scrape-url-${branch.id}`}
                          />
                          <select 
                            className="px-2 py-1 border border-gray-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                            id={`scrape-service-${branch.id}`}
                            defaultValue="auto"
                          >
                            <option value="auto">Auto-detect</option>
                            <optgroup label="Apify Scrapers">
                              <option value="apify-contact">Contact Details</option>
                              <option value="apify-maps">Google Maps</option>
                              <option value="apify-web">Web Scraper</option>
                              <option value="apify-tiktok">TikTok</option>
                              <option value="apify-reddit">Reddit</option>
                              <option value="apify-instagram">Instagram</option>
                              <option value="apify-apollo">Apollo (50k leads)</option>
                            </optgroup>
                            <optgroup label="Bright Data">
                              <option value="bright-search">Google Search</option>
                              <option value="bright-unlock">Web Unlocker</option>
                              <option value="bright-browser">Browser Scraping</option>
                              <option value="bright-ecommerce">E-commerce</option>
                              <option value="bright-social">Social Media</option>
                              <option value="bright-news">News Articles</option>
                            </optgroup>
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <button
                            className="px-3 py-1 bg-green-500 text-white rounded text-xs hover:bg-green-600 transition-colors flex items-center gap-1"
                            onClick={() => handleDataCollection(branch.id, 'scrape')}
                          >
                            🕷️ Scrape
                          </button>
                          <button
                            className="px-3 py-1 bg-purple-500 text-white rounded text-xs hover:bg-purple-600 transition-colors flex items-center gap-1"
                            onClick={() => handleDataCollection(branch.id, 'enhanced-query')}
                          >
                            🚀 Enhanced Query
                          </button>
                          <span className="text-xs text-gray-500 self-center">
                            {branch.id.includes('collecting') ? '⏳ Collecting...' : ''}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500">
                          💡 Enhanced Query: Scrape data first, then ask Claude with real-time context
                        </div>
                      </div>
                    </details>
                  </div>
                </div>
              )}
            </div>
          </DraggableCard>
        ))}
        </div>
      </div>

      {/* Context Menu */}
      {contextMenu.visible && (
        <div 
          className="fixed bg-white border border-gray-300 rounded-lg shadow-lg py-2 z-50 min-w-72 max-h-96 overflow-y-auto"
          style={{ 
            left: `${contextMenu.x}px`, 
            top: `${contextMenu.y}px` 
          }}
        >
          <div className="px-3 py-2 border-b border-gray-200 font-semibold text-gray-700 text-sm">
            Select Queries ({branches.length})
          </div>
          {branches.map((branch) => (
            <div
              key={branch.id}
              className={`w-full text-left px-3 py-2 hover:bg-gray-100 cursor-pointer text-sm flex items-start gap-2 ${
                branch.id === contextMenu.cardId ? 'bg-blue-50 border-l-4 border-blue-500' : ''
              }`}
              onClick={(e) => handleQuerySelect(branch.id, e)}
            >
              <input
                type="checkbox"
                checked={selectedQueries[branch.id] || false}
                onChange={() => {}} // Handled by parent click
                disabled={branch.id === contextMenu.cardId && selectedQueries[branch.id]}
                className={`mt-1 focus:ring-blue-500 border-gray-300 rounded ${
                  branch.id === contextMenu.cardId && selectedQueries[branch.id] 
                    ? 'text-blue-600 bg-blue-600 cursor-not-allowed' 
                    : 'text-blue-600 cursor-pointer'
                }`}
              />
              <div className="flex-1">
                <div className={`font-medium flex items-center gap-2 ${
                  branch.id === contextMenu.cardId ? 'text-blue-900' : 'text-gray-900'
                }`}>
                  <span>Query #{branch.queryNumber}</span>
                  
                  {/* Status indicator */}
                  <span className={`inline-block w-2 h-2 rounded-full ${
                    branch.status === 'completed' ? 'bg-green-500' :
                    branch.status === 'running' ? 'bg-blue-500' :
                    branch.status === 'queued' ? 'bg-yellow-500' :
                    branch.status === 'failed' ? 'bg-red-500' :
                    'bg-gray-500'
                  }`} title={branch.status}></span>
                  
                  {/* Provenance indicator */}
                  {branch.provenance.length > 0 && (
                    <span className="text-xs text-blue-600" title={`Connected from: ${branch.provenance.join(', ')}`}>
                      🔗{branch.provenance.length}
                    </span>
                  )}
                  
                  {branch.id === contextMenu.cardId && (
                    <span className="ml-2 text-xs text-blue-600 font-normal">(Origin)</span>
                  )}
                </div>
                <div className="text-gray-600 truncate mt-1">
                  {branch.text.length > 50 ? `${branch.text.substring(0, 50)}...` : branch.text}
                </div>
                {branch.summary && (
                  <div className="text-xs text-gray-500 truncate">
                    {branch.summary.one_line}
                  </div>
                )}
              </div>
            </div>
          ))}
          {Object.values(selectedQueries).some(selected => selected) && (
            <div className="border-t border-gray-200 px-3 py-2 space-y-3">
              {/* Data Collection Options */}
              <div className="space-y-2">
                <label className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={enableDataCollection}
                    onChange={(e) => setEnableDataCollection(e.target.checked)}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm font-medium text-gray-700">
                    🌐 Enable Real-time Data Collection
                  </span>
                </label>
                
                {enableDataCollection && (
                  <div className="ml-6">
                    <input
                      type="text"
                      placeholder="Enter TikTok URL (e.g., https://www.tiktok.com/tag/bayarea)"
                      value={dataCollectionUrl}
                      onChange={(e) => setDataCollectionUrl(e.target.value)}
                      className="w-full px-3 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Supports hashtag URLs like /tag/example or profile URLs like /@username
                    </p>
                  </div>
                )}
              </div>
              
              <button
                onClick={handleGenerateFromSelected}
                className="w-full bg-blue-600 text-white px-3 py-2 rounded text-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                Generate Connection ({Object.values(selectedQueries).filter(Boolean).length})
                {enableDataCollection && dataCollectionUrl && (
                  <span className="ml-1">+ Live Data</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default VersionComparisonTool;