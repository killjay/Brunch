const axios = require('axios');
const puppeteer = require('puppeteer-core');

class BrightDataService {
  constructor(bearerToken, browserWsEndpoint) {
    this.bearerToken = bearerToken;
    this.browserWsEndpoint = browserWsEndpoint;
    this.baseUrl = 'https://api.brightdata.com';
  }

  // Generic request method for Bright Data API
  async makeRequest(zone, url, options = {}) {
    try {
      const payload = {
        zone,
        url,
        format: 'raw',
        direct: true,
        brd_mobile: 'desktop',
        ...options
      };

      const response = await axios.post(
        `${this.baseUrl}/request`,
        payload,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.bearerToken}`
          },
          timeout: 30000
        }
      );

      return { success: true, data: response.data };
    } catch (error) {
      console.error(`Bright Data API error for zone ${zone}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  // SERP API - Google Search Results
  async searchGoogle(query, options = {}) {
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    return this.makeRequest('serp_api1', searchUrl, options);
  }

  // Web Unlocker - Bypass anti-bot measures
  async unlockWebpage(url, options = {}) {
    return this.makeRequest('web_unlocker1', url, options);
  }

  // Browser API using Puppeteer for complex scraping
  async scrapeBrowser(url, scrapingFunction, options = {}) {
    let browser = null;
    try {
      console.log("Connecting to Bright Data browser...");
      browser = await puppeteer.connect({
        browserWSEndpoint: this.browserWsEndpoint,
      });

      console.log("Connected! Navigating to:", url);
      const page = await browser.newPage();
      
      // Set viewport and user agent
      await page.setViewport({ width: 1920, height: 1080 });
      await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');

      await page.goto(url, { 
        waitUntil: "domcontentloaded", 
        timeout: 60000 
      });

      // Execute custom scraping function
      const result = await scrapingFunction(page);

      return { success: true, data: result };
    } catch (error) {
      console.error('Browser scraping error:', error.message);
      return { success: false, error: error.message };
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }

  // Booking.com scraping example (from your provided code)
  async scrapeBooking(searchLocation, checkIn, checkOut) {
    const url = "https://www.booking.com/";
    
    return this.scrapeBrowser(url, async (page) => {
      // Close popup if exists
      try {
        const closeBtn = await page.waitForSelector('[aria-label="Dismiss sign-in info."]', { 
          timeout: 25000, 
          visible: true 
        });
        await closeBtn.click();
      } catch (e) {
        console.log("No popup to close");
      }

      // Fill search form
      const searchInput = await page.waitForSelector('[data-testid="destination-container"] input', { 
        timeout: 60000 
      });
      await searchInput.type(searchLocation);
      
      await page.click('[data-testid="searchbox-dates-container"]');
      await page.waitForSelector('[data-testid="searchbox-datepicker-calendar"]');
      await page.click(`[data-date="${checkIn}"]`);
      await page.click(`[data-date="${checkOut}"]`);
      
      // Submit and wait for results
      await Promise.all([
        page.click('button[type="submit"]'),
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      ]);

      // Parse results
      return await page.$$eval('[data-testid="property-card"]', els => 
        els.map(el => {
          const name = el.querySelector('[data-testid="title"]')?.innerText;
          const price = el.querySelector('[data-testid="price-and-discounted-price"]')?.innerText;
          const reviewScore = el.querySelector('[data-testid="review-score"]')?.innerText ?? '';
          const [scoreStr, , , reviewsStr = ''] = reviewScore.split('\n');
          const score = parseFloat(scoreStr) || scoreStr;
          const reviews = parseInt(reviewsStr.replace(/\D/g, '')) || reviewsStr;
          return { name, price, score, reviews };
        })
      );
    });
  }

  // Generic e-commerce scraping
  async scrapeEcommerce(url) {
    return this.scrapeBrowser(url, async (page) => {
      // Wait for page to load
      await page.waitForTimeout(3000);

      // Generic product data extraction
      const productData = await page.evaluate(() => {
        const title = document.querySelector('h1')?.innerText || 
                     document.querySelector('[data-testid="product-title"]')?.innerText ||
                     document.querySelector('.product-title')?.innerText;
        
        const price = document.querySelector('[data-testid="price"]')?.innerText ||
                     document.querySelector('.price')?.innerText ||
                     document.querySelector('[class*="price"]')?.innerText;
        
        const description = document.querySelector('[data-testid="description"]')?.innerText ||
                           document.querySelector('.description')?.innerText ||
                           document.querySelector('meta[name="description"]')?.content;

        const images = Array.from(document.querySelectorAll('img')).map(img => img.src);

        return { title, price, description, images: images.slice(0, 5) };
      });

      return productData;
    });
  }

  // Social media post scraping
  async scrapeSocialMedia(url) {
    return this.scrapeBrowser(url, async (page) => {
      await page.waitForTimeout(5000);

      const socialData = await page.evaluate(() => {
        const posts = [];
        
        // Generic social media post selectors
        const postSelectors = [
          '[data-testid="tweet"]',
          '[data-testid="post"]',
          '.post',
          'article',
          '[role="article"]'
        ];

        for (const selector of postSelectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            Array.from(elements).slice(0, 10).forEach(el => {
              const text = el.innerText?.trim();
              const author = el.querySelector('[data-testid="author"]')?.innerText ||
                           el.querySelector('.author')?.innerText;
              const timestamp = el.querySelector('time')?.dateTime ||
                              el.querySelector('[data-testid="timestamp"]')?.innerText;
              
              if (text && text.length > 10) {
                posts.push({ text, author, timestamp });
              }
            });
            break;
          }
        }

        return posts;
      });

      return socialData;
    });
  }

  // News article scraping
  async scrapeNews(url) {
    return this.scrapeBrowser(url, async (page) => {
      await page.waitForTimeout(3000);

      const articleData = await page.evaluate(() => {
        const title = document.querySelector('h1')?.innerText ||
                     document.querySelector('[data-testid="headline"]')?.innerText ||
                     document.querySelector('.headline')?.innerText;

        const content = document.querySelector('article')?.innerText ||
                       document.querySelector('.article-content')?.innerText ||
                       document.querySelector('[data-testid="article-body"]')?.innerText;

        const author = document.querySelector('[data-testid="author"]')?.innerText ||
                      document.querySelector('.author')?.innerText ||
                      document.querySelector('[rel="author"]')?.innerText;

        const publishDate = document.querySelector('time')?.dateTime ||
                           document.querySelector('[data-testid="publish-date"]')?.innerText;

        return { title, content, author, publishDate };
      });

      return articleData;
    });
  }

  // Smart scraping method that chooses appropriate technique
  async smartScrape(url, type = 'auto') {
    if (type === 'auto') {
      // Detect content type from URL
      if (url.includes('booking.com') || url.includes('hotels.com')) {
        type = 'travel';
      } else if (url.includes('amazon.com') || url.includes('ebay.com') || url.includes('shop')) {
        type = 'ecommerce';
      } else if (url.includes('twitter.com') || url.includes('facebook.com') || url.includes('instagram.com')) {
        type = 'social';
      } else if (url.includes('news') || url.includes('blog') || url.includes('article')) {
        type = 'news';
      } else {
        type = 'general';
      }
    }

    switch (type) {
      case 'travel':
        // For travel sites, use booking scraping as template
        return this.unlockWebpage(url);
      case 'ecommerce':
        return this.scrapeEcommerce(url);
      case 'social':
        return this.scrapeSocialMedia(url);
      case 'news':
        return this.scrapeNews(url);
      case 'search':
        // Extract search query from URL and use SERP API
        const query = new URL(url).searchParams.get('q') || 
                     new URL(url).searchParams.get('query') ||
                     'general search';
        return this.searchGoogle(query);
      default:
        return this.unlockWebpage(url);
    }
  }
}

module.exports = BrightDataService;