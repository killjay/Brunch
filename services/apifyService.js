const { ApifyClient } = require('apify-client');

class ApifyService {
  constructor(token) {
    this.client = new ApifyClient({
      token: token,
      maxRetries: 3,
      minDelayBetweenRetriesMillis: 500,
      timeoutSecs: 360
    });
  }

  // Enhanced method to run actor and get results using official client
  async runActorAndGetResults(actorId, input = {}) {
    try {
      console.log(`Starting Apify actor: ${actorId}`);
      console.log('Input:', JSON.stringify(input, null, 2));
      
      // Run the actor and wait for it to finish
      const run = await this.client.actor(actorId).call(input);
      
      console.log(`Actor run completed: ${run.id}`);
      console.log(`Status: ${run.status}`);
      console.log(`Default dataset ID: ${run.defaultDatasetId}`);
      
      if (run.status === 'SUCCEEDED' && run.defaultDatasetId) {
        // Get results from the dataset
        const { items } = await this.client.dataset(run.defaultDatasetId).listItems();
        
        console.log(`Retrieved ${items.length} items from dataset`);
        
        return { 
          success: true, 
          results: items,
          runId: run.id,
          datasetId: run.defaultDatasetId,
          status: run.status
        };
      } else {
        return { 
          success: false, 
          error: `Actor run ${run.status}`,
          runId: run.id,
          status: run.status
        };
      }
    } catch (error) {
      console.error('Error in runActorAndGetResults:', error.message);
      return { 
        success: false, 
        error: error.message
      };
    }
  }

  // Specific scraper methods
  async scrapeContactDetails(input) {
    return this.runActorAndGetResults('vdrmota~contact-info-scraper', input);
  }

  async scrapeGoogleMaps(input) {
    return this.runActorAndGetResults('compass~crawler-google-places', input);
  }

  async scrapeWebPages(input) {
    return this.runActorAndGetResults('sBGtrflFcHNsRwlla', input);
  }

  async scrapeTikTok(input) {
    // Transform input to match the correct TikTok scraper format
    const actorInput = {
      hashtags: input.hashtags || ["fyp"], // Default to "fyp" hashtag if no specific hashtags
      resultsPerPage: input.resultsPerPage || 100,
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
      proxyCountryCode: "None",
      ...input // Allow override of any parameters
    };
    
    // If URL is provided, try to extract hashtags or profile info
    if (input.url) {
      try {
        const url = input.url;
        if (url.includes('/tag/')) {
          // Extract hashtag from URL like https://www.tiktok.com/tag/bayarea
          const tagMatch = url.match(/\/tag\/([^\/\?]+)/);
          if (tagMatch) {
            actorInput.hashtags = [tagMatch[1]];
          }
        } else if (url.includes('/@')) {
          // For profile URLs, we'll search for the profile content
          const profileMatch = url.match(/@([^\/\?]+)/);
          if (profileMatch) {
            actorInput.profiles = [profileMatch[1]];
            actorInput.profileScrapeSections = ["videos"];
          }
        }
      } catch (e) {
        console.log('Could not parse TikTok URL, using default hashtags');
      }
    }
    
    return this.runActorAndGetResults('GdWCkxBtKWOsKjdch', actorInput);
  }

  async scrapeReddit(input) {
    return this.runActorAndGetResults('trudax~reddit-scraper-lite', input);
  }

  async scrapeInstagram(input) {
    return this.runActorAndGetResults('apify~instagram-scraper', input);
  }

  async scrapeApollo(input) {
    return this.runActorAndGetResults('code_crafter~apollo-io-scraper', input);
  }

  // Smart scraper selector based on URL or content type
  async smartScrape(url, options = {}) {
    const { type = 'auto', ...input } = options;
    
    // Auto-detect scraper based on URL
    if (type === 'auto') {
      if (url.includes('google.com/maps') || url.includes('maps.google.com')) {
        return this.scrapeGoogleMaps({ ...input, searchQuery: url });
      } else if (url.includes('tiktok.com')) {
        // Handle different TikTok URL types
        if (url.includes('/tag/')) {
          // Hashtag URL like https://www.tiktok.com/tag/bayarea
          const tagMatch = url.match(/\/tag\/([^\/\?]+)/);
          const hashtag = tagMatch ? tagMatch[1] : 'fyp';
          return this.scrapeTikTok({ ...input, url, hashtags: [hashtag] });
        } else if (url.includes('/@')) {
          // Profile URL like https://www.tiktok.com/@username
          const profileMatch = url.match(/@([^\/\?]+)/);
          const profile = profileMatch ? profileMatch[1] : 'tiktok';
          return this.scrapeTikTok({ ...input, url, profiles: [profile] });
        } else {
          // Default to fyp hashtag for other TikTok URLs
          return this.scrapeTikTok({ ...input, url, hashtags: ['fyp'] });
        }
      } else if (url.includes('reddit.com')) {
        return this.scrapeReddit({ ...input, url });
      } else if (url.includes('instagram.com')) {
        return this.scrapeInstagram({ ...input, url });
      } else if (url.includes('apollo.io')) {
        return this.scrapeApollo({ ...input, url });
      } else {
        // Default to web scraper
        return this.scrapeWebPages({ ...input, url });
      }
    }
    
    // Use specific scraper type
    switch (type) {
      case 'contact':
        return this.scrapeContactDetails({ ...input, url });
      case 'maps':
        return this.scrapeGoogleMaps({ ...input, searchQuery: url });
      case 'web':
        return this.scrapeWebPages({ ...input, url });
      case 'tiktok':
        // Handle different TikTok URL types for explicit type
        if (url.includes('/tag/')) {
          // Hashtag URL
          const tagMatch = url.match(/\/tag\/([^\/\?]+)/);
          const hashtag = tagMatch ? tagMatch[1] : 'fyp';
          return this.scrapeTikTok({ ...input, url, hashtags: [hashtag] });
        } else if (url.includes('/@')) {
          // Profile URL
          const profileMatch = url.match(/@([^\/\?]+)/);
          const profile = profileMatch ? profileMatch[1] : 'tiktok';
          return this.scrapeTikTok({ ...input, url, profiles: [profile] });
        } else {
          // Default to fyp hashtag
          return this.scrapeTikTok({ ...input, url, hashtags: ['fyp'] });
        }
      case 'reddit':
        return this.scrapeReddit({ ...input, url });
      case 'instagram':
        return this.scrapeInstagram({ ...input, url });
      case 'apollo':
        return this.scrapeApollo({ ...input, url });
      default:
        return this.scrapeWebPages({ ...input, url });
    }
  }
}

module.exports = ApifyService;