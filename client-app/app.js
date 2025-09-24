import express from 'express';
import session from 'express-session';
import { Issuer, generators } from 'openid-client';

const app = express();
const PORT = 5008;

app.use(session({
  secret: 'some-random-secret-change-in-production',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false }
}));

let client;

async function setupClient() {
  const issuer = await Issuer.discover('http://localhost:5005');
  
  client = new issuer.Client({
    client_id: 'test_client_1',
    client_secret: 'super_secret_123',
    redirect_uris: ['http://localhost:5008/callback'],
    response_types: ['code'],
  });
}

app.get('/', (req, res) => {
  const user = req.session.user;
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>OIDC Client App</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          max-width: 800px;
          margin: 50px auto;
          padding: 20px;
        }
        .button {
          display: inline-block;
          padding: 10px 20px;
          background-color: #007bff;
          color: white;
          text-decoration: none;
          border-radius: 5px;
          margin: 10px 5px;
        }
        .button:hover {
          background-color: #0056b3;
        }
        .user-info {
          background-color: #f0f0f0;
          padding: 20px;
          border-radius: 5px;
          margin-top: 20px;
        }
        pre {
          background-color: #f4f4f4;
          padding: 10px;
          border-radius: 3px;
          overflow-x: auto;
        }
      </style>
    </head>
    <body>
      <h1>OAuth/OIDC Client Application</h1>
      ${user ? `
        <h2>Welcome!</h2>
        <div class="user-info">
          <h3>User Information:</h3>
          <pre>${JSON.stringify(user, null, 2)}</pre>
        </div>
        <a href="/logout" class="button">Logout</a>
      ` : `
        <p>You are not logged in.</p>
        <a href="/login" class="button">Login with OIDC Provider</a>
      `}
    </body>
    </html>
  `);
});

app.get('/login', (req, res) => {
  const code_verifier = generators.codeVerifier();
  const code_challenge = generators.codeChallenge(code_verifier);
  
  req.session.code_verifier = code_verifier;
  
  const authorizationUrl = client.authorizationUrl({
    scope: 'openid profile email',
    code_challenge,
    code_challenge_method: 'S256',
  });
  
  res.redirect(authorizationUrl);
});

app.get('/callback', async (req, res) => {
  try {
    const params = client.callbackParams(req);
    const tokenSet = await client.callback(
      'http://localhost:5008/callback',
      params,
      { code_verifier: req.session.code_verifier }
    );
    
    const userinfo = await client.userinfo(tokenSet.access_token);
    
    req.session.user = {
      ...userinfo,
      id_token: tokenSet.id_token,
      access_token: tokenSet.access_token,
    };
    
    res.redirect('/');
  } catch (error) {
    console.error('Callback error:', error);
    res.status(500).send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Error</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            max-width: 800px;
            margin: 50px auto;
            padding: 20px;
          }
          .error {
            background-color: #f8d7da;
            color: #721c24;
            padding: 15px;
            border-radius: 5px;
            border: 1px solid #f5c6cb;
          }
          a {
            color: #007bff;
            text-decoration: none;
          }
        </style>
      </head>
      <body>
        <h1>Authentication Error</h1>
        <div class="error">
          <p>An error occurred during authentication:</p>
          <pre>${error.message}</pre>
        </div>
        <p><a href="/">Go back home</a></p>
      </body>
      </html>
    `);
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

setupClient().then(() => {
  app.listen(PORT, () => {
    console.log(`Client app running at http://localhost:${PORT}`);
    console.log(`Make sure the OIDC provider is running at http://localhost:5005`);
  });
}).catch(err => {
  console.error('Failed to setup client:', err);
  process.exit(1);
});