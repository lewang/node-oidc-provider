import express from 'express';
import session from 'express-session';
import { Issuer, generators } from 'openid-client';
import crypto from 'crypto';

// Configuration with environment variables
const config = {
  port: process.env.CLIENT_PORT || 5008,
  providerUrl: process.env.PROVIDER_URL || 'http://localhost:5005',
  clientId: process.env.CLIENT_ID || 'test_client_1',
  clientSecret: process.env.CLIENT_SECRET || 'super_secret_123',
  sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  isProduction: process.env.NODE_ENV === 'production',
};

const app = express();
let client;

// HTML Templates
const pageStyles = `
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      min-height: 100vh;
    }
    .container {
      max-width: 800px;
      margin: 50px auto;
      padding: 2rem;
      background: white;
      border-radius: 10px;
      box-shadow: 0 10px 40px rgba(0,0,0,0.1);
    }
    h1 {
      color: #667eea;
      margin-bottom: 1rem;
      font-size: 2rem;
    }
    h2 { 
      color: #555;
      margin: 1rem 0;
    }
    .button {
      display: inline-block;
      padding: 12px 24px;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      text-decoration: none;
      border-radius: 6px;
      margin: 10px 5px;
      transition: transform 0.2s, box-shadow 0.2s;
      font-weight: 600;
    }
    .button:hover {
      transform: translateY(-2px);
      box-shadow: 0 5px 15px rgba(102, 126, 234, 0.4);
    }
    .button.secondary {
      background: #6c757d;
    }
    .user-info {
      background-color: #f8f9fa;
      padding: 20px;
      border-radius: 8px;
      margin: 20px 0;
      border-left: 4px solid #667eea;
    }
    .token-info {
      margin-top: 20px;
      padding-top: 20px;
      border-top: 1px solid #dee2e6;
    }
    pre {
      background-color: #f4f4f4;
      padding: 15px;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 14px;
      line-height: 1.4;
    }
    .error {
      background-color: #f8d7da;
      color: #721c24;
      padding: 15px;
      border-radius: 6px;
      border: 1px solid #f5c6cb;
      margin: 20px 0;
    }
    .success {
      background-color: #d4edda;
      color: #155724;
      padding: 15px;
      border-radius: 6px;
      border: 1px solid #c3e6cb;
      margin: 20px 0;
    }
    .status-badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 12px;
      font-size: 12px;
      font-weight: 600;
      background: #28a745;
      color: white;
      margin-left: 10px;
    }
    details {
      margin-top: 20px;
      padding: 15px;
      background: #f8f9fa;
      border-radius: 6px;
    }
    summary {
      cursor: pointer;
      font-weight: 600;
      color: #667eea;
    }
  </style>
`;

const createPage = (title, content) => `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    ${pageStyles}
  </head>
  <body>
    <div class="container">
      ${content}
    </div>
  </body>
  </html>
`;

// Middleware
app.use(session({
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: config.isProduction,
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  },
  name: 'oidc_client_session',
}));

// Middleware to check client initialization (optional - mainly for defensive coding)
// In practice, the server won't start without successful client initialization
const requireClient = (req, res, next) => {
  if (!client) {
    return res.status(503).send(createPage('Service Unavailable', 
      '<h1>Service Temporarily Unavailable</h1>' +
      '<div class="error">The OIDC client is not initialized. Please check the server logs.</div>'
    ));
  }
  next();
};

// Helper functions
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}

function formatUserInfo(user) {
  const { access_token, id_token, ...userInfo } = user;
  return {
    userInfo,
    tokens: { 
      hasAccessToken: !!access_token,
      hasIdToken: !!id_token,
    }
  };
}

// Routes
app.get('/', (req, res) => {
  const user = req.session.user;
  
  let content;
  if (user) {
    const { userInfo, tokens } = formatUserInfo(user);
    content = `
      <h1>OAuth/OIDC Client Application</h1>
      <div class="success">
        <strong>✓ Authentication Successful</strong>
        <span class="status-badge">Active Session</span>
      </div>
      
      <div class="user-info">
        <h2>User Information</h2>
        <pre>${escapeHtml(JSON.stringify(userInfo, null, 2))}</pre>
        
        <div class="token-info">
          <h3>Token Status</h3>
          <p>Access Token: ${tokens.hasAccessToken ? '✓ Present' : '✗ Missing'}</p>
          <p>ID Token: ${tokens.hasIdToken ? '✓ Present' : '✗ Missing'}</p>
        </div>
      </div>
      
      <details>
        <summary>View Raw Token Data</summary>
        <pre>${escapeHtml(JSON.stringify(user, null, 2))}</pre>
      </details>
      
      <div style="margin-top: 30px;">
        <a href="/logout" class="button secondary">Logout</a>
      </div>
    `;
  } else {
    content = `
      <h1>OAuth/OIDC Client Application</h1>
      <p style="margin: 20px 0; color: #666;">
        Welcome to the OAuth/OIDC demo client. This application demonstrates 
        the authorization code flow with PKCE.
      </p>
      
      <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <h3>Configuration</h3>
        <p>Provider: <code>${config.providerUrl}</code></p>
        <p>Client ID: <code>${config.clientId}</code></p>
        <p>Port: <code>${config.port}</code></p>
      </div>
      
      <a href="/login" class="button">Login with OIDC Provider</a>
    `;
  }
  
  res.send(createPage('OIDC Client App', content));
});

app.get('/login', requireClient, (req, res) => {
  try {
    const code_verifier = generators.codeVerifier();
    const code_challenge = generators.codeChallenge(code_verifier);
    
    req.session.code_verifier = code_verifier;
    req.session.state = generators.state();
    
    const authorizationUrl = client.authorizationUrl({
      scope: 'openid profile email',
      code_challenge,
      code_challenge_method: 'S256',
      state: req.session.state,
    });
    
    console.log(`Redirecting to authorization URL: ${authorizationUrl}`);
    res.redirect(authorizationUrl);
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).send(createPage('Login Error',
      '<h1>Login Error</h1>' +
      `<div class="error">Failed to initiate login: ${escapeHtml(error.message)}</div>` +
      '<p><a href="/">Go back home</a></p>'
    ));
  }
});

app.get('/callback', requireClient, async (req, res) => {
  try {
    const params = client.callbackParams(req);
    
    // Validate state parameter
    if (params.state !== req.session.state) {
      throw new Error('State mismatch - possible CSRF attack');
    }
    
    // Exchange code for tokens
    const tokenSet = await client.callback(
      `http://localhost:${config.port}/callback`,
      params,
      { 
        code_verifier: req.session.code_verifier,
        state: req.session.state,
      }
    );
    
    console.log('Token exchange successful');
    
    // Fetch user information
    const userinfo = await client.userinfo(tokenSet.access_token);
    console.log('User info retrieved:', userinfo.sub);
    
    // Store user session
    req.session.user = {
      ...userinfo,
      id_token: tokenSet.id_token,
      access_token: tokenSet.access_token,
      refresh_token: tokenSet.refresh_token,
    };
    
    // Clean up PKCE/state from session
    delete req.session.code_verifier;
    delete req.session.state;
    
    res.redirect('/');
  } catch (error) {
    console.error('Callback error:', error);
    
    let errorMessage = error.message;
    if (error.error_description) {
      errorMessage = `${error.error}: ${error.error_description}`;
    }
    
    res.status(500).send(createPage('Authentication Error',
      '<h1>Authentication Error</h1>' +
      '<div class="error">' +
      '<p><strong>An error occurred during authentication:</strong></p>' +
      `<pre>${escapeHtml(errorMessage)}</pre>` +
      '</div>' +
      '<p><a href="/">Go back home</a></p>'
    ));
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Session destroy error:', err);
    }
    res.redirect('/');
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: client ? 'healthy' : 'initializing',
    provider: config.providerUrl,
    uptime: process.uptime(),
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).send(createPage('Server Error',
    '<h1>Internal Server Error</h1>' +
    '<div class="error">An unexpected error occurred. Please try again later.</div>' +
    '<p><a href="/">Go back home</a></p>'
  ));
});

// Initialize OIDC client and start server
async function start() {
  try {
    console.log(`Discovering OIDC provider at ${config.providerUrl}...`);
    const issuer = await Issuer.discover(config.providerUrl);
    
    console.log(`Discovered issuer: ${issuer.issuer}`);
    
    client = new issuer.Client({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uris: [`http://localhost:${config.port}/callback`],
      response_types: ['code'],
    });
    
    app.listen(config.port, () => {
      console.log('----------------------------------------');
      console.log(`Client app running at http://localhost:${config.port}`);
      console.log(`Provider URL: ${config.providerUrl}`);
      console.log(`Client ID: ${config.clientId}`);
      console.log(`Environment: ${config.isProduction ? 'production' : 'development'}`);
      console.log('----------------------------------------');
    });
  } catch (error) {
    console.error('Failed to start application:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...');
  process.exit(0);
});

start();