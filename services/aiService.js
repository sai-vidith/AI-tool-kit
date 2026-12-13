const llm = require('./llm');
const axios = require('axios');

class AIService {
  constructor() {
    this.groqApiKey = process.env.GROQ_API_KEY;
    this.groqBaseUrl = (process.env.GROQ_BASE_URL || 'https://api.groq.com') + '/openai/v1';
    this.chatbotAPI = process.env.CHATBOT_API_KEY;
  }

  // Initialize Groq API client
  getModel(modelName = (process.env.GROQ_MODEL || 'qwen/qwen3.8-27b')) {
    return {
      model: modelName,
      apiKey: this.groqApiKey,
      baseUrl: this.groqBaseUrl
    };
  }

  // Generate website content based on business information
  async generateWebsiteContent(businessInfo) {
    console.log('🤖 Generating website content for:', businessInfo.name);
    const prompt = `Create comprehensive website content for a business with the following information:

Business Name: ${businessInfo.name}
Industry: ${businessInfo.industry}
Description: ${businessInfo.description}
Target Audience: ${businessInfo.targetAudience || 'General public'}
Key Services: ${businessInfo.keyServices?.join(', ') || 'Not specified'}

Generate a complete website structure in JSON format with the following sections:
{
  "hero": {
    "headline": "Compelling main headline",
    "subheadline": "Supporting description",
    "ctaText": "Call to action button text"
  },
  "about": {
    "title": "About section title",
    "content": "2-3 paragraphs about the business"
  },
  "services": [
    {
      "title": "Service name",
      "description": "Service description",
      "icon": "briefcase"
    }
  ],
  "features": [
    {
      "title": "Feature name",
      "description": "Feature description"
    }
  ],
  "contact": {
    "title": "Contact section title",
    "description": "Contact description"
  },
  "seo": {
    "title": "SEO page title",
    "description": "Meta description",
    "keywords": ["keyword1", "keyword2", "keyword3"]
  }
}

Make the content professional, engaging, and tailored to the specific business and industry.
Do NOT invent customer testimonials, reviews, ratings, prices, awards, years in business or statistics: only use facts given above.
Give one service for each key service listed, in the same order and using the owner's names (at most 6). If none are listed, give 3 that fit the business.
Return only valid JSON without markdown formatting or code blocks.`;

    const result = await llm.generateJSON({
      task: 'website-content',
      system: 'You write website copy for small businesses in India. Reply with one JSON object only.',
      prompt,
      requiredKeys: ['hero', 'about', 'services', 'seo']
    });
    if (result.ok) {
      return { ...result.data, _meta: { source: 'llm', model: llm.MODEL(), attempts: result.attempts, ms: result.ms } };
    }
    console.log(`🔄 Using fallback website content (${result.reason})`);
    return { ...this.getFallbackContent(businessInfo), _meta: { source: 'fallback', reason: result.reason } };
  }

  // Fallback content when AI service fails
  getFallbackContent(businessInfo) {
    console.log('📝 Generating fallback content for:', businessInfo.name);

    return {
      hero: {
        headline: `Welcome to ${businessInfo.name}`,
        subheadline: businessInfo.description || `Professional ${businessInfo.industry} services`,
        ctaText: "Get Started"
      },
      about: {
        title: "About Us",
        content: `${businessInfo.name} is a leading ${businessInfo.industry} company dedicated to providing exceptional services. We pride ourselves on quality, reliability, and customer satisfaction. Our team of professionals is committed to delivering results that exceed expectations.`
      },
      services: (businessInfo.keyServices || ['Consulting', 'Support', 'Solutions']).map(service => ({
        title: service,
        description: `Professional ${service.toLowerCase()} services tailored to your needs`,
        icon: "briefcase"
      })),
      features: [
        {
          title: "Professional Service",
          description: "High-quality professional services delivered by experienced team members"
        },
        {
          title: "Customer Focus",
          description: "We put our customers first and ensure their satisfaction with every project"
        },
        {
          title: "Reliable Support",
          description: "Ongoing support and maintenance to keep your business running smoothly"
        }
      ],
      testimonials: [], // never fabricate reviews
      contact: {
        title: "Contact Us",
        description: "Get in touch with us today to learn more about our services"
      },
      seo: {
        title: `${businessInfo.name} - Professional ${businessInfo.industry} Services`,
        description: businessInfo.description || `Professional ${businessInfo.industry} services by ${businessInfo.name}`,
        keywords: [businessInfo.name, businessInfo.industry, "professional", "services"]
      }
    };
  }

  // Generate marketing email content
  async generateMarketingEmail(businessInfo, emailType, targetAudience) {
    try {
      const model = this.getModel();
      
      const prompt = `
        Create a ${emailType} marketing email for:
        
        Business: ${businessInfo.name}
        Industry: ${businessInfo.industry}
        Target Audience: ${targetAudience}
        
        Generate an email with:
        1. Compelling subject line
        2. Personalized greeting
        3. Engaging body content
        4. Clear call-to-action
        5. Professional signature
        
        Make it conversion-focused and appropriate for the industry.
        Return as JSON with fields: subject, greeting, body, cta, signature.
      `;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return JSON.parse(text);
    } catch (error) {
      console.error('Error generating marketing email:', error);
      throw new Error('Failed to generate marketing email');
    }
  }

  // Generate newsletter content
  async generateNewsletter(businessInfo, topics, previousNewsletters = []) {
    try {
      const model = this.getModel();
      
      const prompt = `
        Create a newsletter for ${businessInfo.name} in the ${businessInfo.industry} industry.
        
        Topics to cover: ${topics.join(', ')}
        
        Generate a newsletter with:
        1. Catchy subject line
        2. Welcome message
        3. 3-4 main articles/sections
        4. Industry insights
        5. Call-to-action
        6. Footer with unsubscribe
        
        Make it informative, engaging, and valuable to subscribers.
        Return as JSON with structured content.
      `;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return JSON.parse(text);
    } catch (error) {
      console.error('Error generating newsletter:', error);
      throw new Error('Failed to generate newsletter');
    }
  }

  // Analyze customer feedback sentiment
  async analyzeFeedback(feedbackTexts) {
    try {
      const model = this.getModel();
      
      const prompt = `
        Analyze the following customer feedback texts for sentiment, themes, and actionable insights:
        
        Feedback:
        ${feedbackTexts.map((text, index) => `${index + 1}. ${text}`).join('\n')}
        
        Provide analysis in JSON format with:
        1. Overall sentiment (positive, negative, neutral) with confidence score
        2. Key themes and topics mentioned
        3. Specific issues or complaints
        4. Positive highlights
        5. Actionable recommendations for business improvement
        6. Sentiment breakdown by individual feedback
        
        Be thorough and provide specific, actionable insights.
      `;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return JSON.parse(text);
    } catch (error) {
      console.error('Error analyzing feedback:', error);
      throw new Error('Failed to analyze feedback');
    }
  }

  // Generate business insights
  async generateBusinessInsights(businessData) {
    try {
      const model = this.getModel();
      
      const prompt = `
        Analyze the following business data and provide strategic insights:
        
        Business: ${businessData.name}
        Industry: ${businessData.industry}
        Website Traffic: ${businessData.websiteTraffic || 'N/A'}
        Customer Feedback Count: ${businessData.feedbackCount || 0}
        Marketing Campaigns: ${businessData.campaignCount || 0}
        
        Generate insights in JSON format with:
        1. Performance summary
        2. Growth opportunities
        3. Marketing recommendations
        4. Customer engagement strategies
        5. Competitive advantages to leverage
        6. Areas for improvement
        
        Provide specific, actionable recommendations.
      `;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return JSON.parse(text);
    } catch (error) {
      console.error('Error generating business insights:', error);
      throw new Error('Failed to generate business insights');
    }
  }

  // Generate product descriptions
  async generateProductDescription(productInfo) {
    try {
      const model = this.getModel();
      
      const prompt = `
        Create a compelling product description for:
        
        Product Name: ${productInfo.name}
        Category: ${productInfo.category}
        Features: ${productInfo.features?.join(', ')}
        Target Audience: ${productInfo.targetAudience}
        Price Range: ${productInfo.priceRange}
        
        Generate a description that:
        1. Highlights key benefits
        2. Addresses customer pain points
        3. Includes persuasive language
        4. Optimizes for SEO
        5. Includes a strong call-to-action
        
        Return as JSON with: title, shortDescription, fullDescription, keyFeatures, seoKeywords.
      `;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return JSON.parse(text);
    } catch (error) {
      console.error('Error generating product description:', error);
      throw new Error('Failed to generate product description');
    }
  }

  // Generate social media content
  async generateSocialMediaContent(businessInfo, platform, contentType) {
    try {
      const model = this.getModel();
      
      const prompt = `
        Create ${contentType} content for ${platform} for:
        
        Business: ${businessInfo.name}
        Industry: ${businessInfo.industry}
        Target Audience: ${businessInfo.targetAudience}
        
        Generate content optimized for ${platform} with:
        1. Platform-appropriate length and format
        2. Engaging hooks and calls-to-action
        3. Relevant hashtags
        4. Visual content suggestions
        
        Return as JSON with: content, hashtags, visualSuggestions, bestPostTime.
      `;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return JSON.parse(text);
    } catch (error) {
      console.error('Error generating social media content:', error);
      throw new Error('Failed to generate social media content');
    }
  }
}

module.exports = new AIService();
