const { ApifyClient } = require('apify-client');
require('dotenv').config();

async function testApify() {
    console.log('Testing updated Apify TikTok integration...');
    console.log('Token:', process.env.APIFY_TOKEN ? 'Present' : 'Missing');
    
    const client = new ApifyClient({
        token: process.env.APIFY_TOKEN,
        maxRetries: 3,
        minDelayBetweenRetriesMillis: 500,
        timeoutSecs: 360
    });

    try {
        console.log('Testing TikTok scraper with actor: GdWCkxBtKWOsKjdch');
        console.log('Searching for Bay Area content...');
        
        const input = {
            hashtags: ["bayarea"],
            resultsPerPage: 10,
            profileScrapeSections: ["videos"],
            profileSorting: "latest",
            excludePinnedPosts: false,
            searchSection: "",
            maxProfilesPerQuery: 10,
            scrapeRelatedVideos: false,
            shouldDownloadVideos: false,
            shouldDownloadCovers: false,
            shouldDownloadSubtitles: false,
            shouldDownloadSlideshowImages: false,
            shouldDownloadAvatars: false,
            shouldDownloadMusicCovers: false,
            proxyCountryCode: "None"
        };
        
        console.log('Input:', JSON.stringify(input, null, 2));
        
        // Run the actor
        const run = await client.actor('GdWCkxBtKWOsKjdch').call(input);
        
        console.log('Run completed:', {
            id: run.id,
            status: run.status,
            datasetId: run.defaultDatasetId
        });
        
        if (run.status === 'SUCCEEDED' && run.defaultDatasetId) {
            const { items } = await client.dataset(run.defaultDatasetId).listItems();
            console.log(`Found ${items.length} Bay Area TikTok items`);
            if (items.length > 0) {
                console.log('Sample item:', {
                    id: items[0].id,
                    text: items[0].text?.substring(0, 100) + '...',
                    authorName: items[0].authorMeta?.name,
                    hashtags: items[0].hashtags?.map(h => h.name),
                    webVideoUrl: items[0].webVideoUrl
                });
            }
        } else {
            console.error('Run failed:', run.status);
        }
        
    } catch (error) {
        console.error('Error:', error.message);
        console.error('Full error:', error);
    }
}

testApify();