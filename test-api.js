const axios = require('axios');

async function testClaudeWithData() {
    console.log('Testing Claude with data endpoint...');
    
    try {
        const response = await axios.post('http://localhost:3001/api/claude/with-data', {
            message: 'What are the latest trends in San Francisco based on the TikTok data?',
            scrapingRequests: [{
                url: 'https://www.tiktok.com/tag/sanfrancisco',
                service: 'apify',
                options: {
                    resultsPerPage: 20  // Get 20 items, server will limit to top 10
                }
            }]
        });
        
        console.log('Success!', {
            status: response.status,
            responseLength: response.data.content?.length || 0,
            scrapedData: response.data.scrapedData ? 'Data collected' : 'No data'
        });
        
        if (response.data.scrapedData) {
            console.log('Scraped data items:', response.data.scrapedData.length);
        }
        
    } catch (error) {
        console.error('Error details:', {
            message: error.message,
            response: error.response?.data,
            status: error.response?.status,
            stack: error.stack
        });
    }
}

testClaudeWithData();