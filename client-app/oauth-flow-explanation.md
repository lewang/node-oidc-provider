# OAuth/OIDC Flow with Session Cookies Explained

## Overview
The session cookie is crucial for maintaining state throughout the OAuth authorization code flow. It allows the client app to securely store temporary data (like PKCE verifier) and user information across HTTP requests.

## The Complete Flow

```mermaid
sequenceDiagram
    participant Browser
    participant ClientApp as Client App<br/>(localhost:5008)
    participant Session as Session Store<br/>(Memory)
    participant Provider as OIDC Provider<br/>(localhost:5005)

    Note over Browser,Session: Initial Visit
    Browser->>ClientApp: GET / (no cookie)
    ClientApp->>ClientApp: Create new session
    ClientApp->>Session: Store empty session
    ClientApp-->>Browser: Home page + Set-Cookie: oidc_client_session=abc123
    Note over Browser: Cookie stored:<br/>oidc_client_session=abc123

    Note over Browser,Session: Login Flow Starts
    Browser->>ClientApp: GET /login<br/>Cookie: oidc_client_session=abc123
    ClientApp->>Session: Retrieve session (abc123)
    ClientApp->>ClientApp: Generate PKCE verifier & challenge
    ClientApp->>Session: Store verifier in session
    ClientApp-->>Browser: Redirect to Provider with challenge
    
    Note over Browser,Provider: Authorization at Provider
    Browser->>Provider: GET /authorize?client_id=...<br/>&code_challenge=...
    Provider-->>Browser: Login form
    Browser->>Provider: POST credentials
    Provider->>Provider: Validate user
    Provider-->>Browser: Redirect to callback with code

    Note over Browser,Session: Token Exchange
    Browser->>ClientApp: GET /callback?code=xyz<br/>Cookie: oidc_client_session=abc123
    ClientApp->>Session: Retrieve session (get verifier)
    ClientApp->>Provider: POST /token<br/>code + verifier
    Provider->>Provider: Validate code & verifier
    Provider-->>ClientApp: Tokens (access_token, id_token)
    ClientApp->>Provider: GET /userinfo<br/>with access_token
    Provider-->>ClientApp: User information
    ClientApp->>Session: Store user info in session
    ClientApp-->>Browser: Redirect to /<br/>(cookie unchanged)

    Note over Browser,Session: Authenticated State
    Browser->>ClientApp: GET /<br/>Cookie: oidc_client_session=abc123
    ClientApp->>Session: Retrieve session (has user info)
    ClientApp-->>Browser: Show user dashboard
```

## Key Points About the Cookie

### 1. **Cookie Creation**
```javascript
app.use(session({
  secret: 'some-random-secret-change-in-production',
  name: 'oidc_client_session'  // Cookie name
}));
```
- First visit creates a session and sets cookie
- Browser automatically includes this cookie in all subsequent requests to the same domain

### 2. **Cookie Contents**
The cookie itself (`oidc_client_session=abc123`) contains only a **session ID**, not the actual data:
```
Set-Cookie: oidc_client_session=s%3Aj%3A%7B%22cookie%22%3A%7B%22originalMaxAge%22%3Anull%2C%22expires%22%3Anull%2C%22secure%22%3Afalse%2C%22httpOnly%22%3Atrue%2C%22path%22%3A%22%2F%22%7D%7D.xyzabc123; Path=/; HttpOnly
```

### 3. **Session Data Storage**
The actual session data is stored server-side:
```javascript
// During login
req.session.code_verifier = 'generated_verifier_string';
req.session.state = 'random_state_string';

// After successful auth
req.session.user = {
  sub: 'user123',
  name: 'John Doe',
  email: 'john@example.com',
  access_token: 'token...',
  id_token: 'jwt...'
};
```

### 4. **Cookie Security Settings**

| Setting | Purpose | Example |
|---------|---------|---------|
| `httpOnly: true` | Prevents JavaScript access (XSS protection) | Cookie can't be read via `document.cookie` |
| `secure: false` | Allows HTTP (for localhost dev) | Cookie works on `http://localhost` |
| `sameSite: 'lax'` | CSRF protection | Cookie only sent with same-site requests |
| `maxAge: 86400000` | Session expiration (24 hours) | Auto-expires after time limit |

## Why Cookies are Essential for OAuth Flow

### Without Cookies (Would Break):
```mermaid
graph LR
    A[Login: Generate<br/>PKCE verifier] -->|❌ Can't store| B[Callback: Need<br/>verifier to exchange code]
    B -->|❌ Can't store| C[Home: Need user<br/>info to show dashboard]
```

### With Cookies (Works):
```mermaid
graph LR
    A[Login: Generate<br/>PKCE verifier] -->|✅ Store in session| B[Callback: Retrieve<br/>verifier from session]
    B -->|✅ Store user in session| C[Home: Retrieve user<br/>from session]
```

## Session Data Through the Flow

### Step 1: Initial Visit
```javascript
req.session = {}  // Empty session created
```

### Step 2: During Login
```javascript
req.session = {
  code_verifier: 'RkY3N0k5QjZ3ajQwV2t5MG1UdlN1dGNhZTFobWs',
  state: 'xyz789'
}
```

### Step 3: After Callback
```javascript
req.session = {
  // PKCE data cleared
  user: {
    sub: 'user123',
    name: 'John Doe',
    email: 'john@example.com',
    access_token: 'eyJhbGciOiJSUzI1NiIs...',
    id_token: 'eyJhbGciOiJSUzI1NiIs...'
  }
}
```

### Step 4: Subsequent Visits
Browser sends cookie → Server retrieves session → User stays logged in

## Common Issues Without Proper Cookie Configuration

1. **`secure: true` on HTTP**: Session won't persist, login immediately lost
2. **No `httpOnly`**: Vulnerable to XSS attacks stealing session
3. **`saveUninitialized: true`**: Creates unnecessary sessions for all visitors
4. **Missing session secret**: Insecure session signing
5. **No maxAge**: Sessions never expire (security risk)

## Browser Developer Tools View

In Chrome DevTools (Application → Cookies), you'd see:
```
Name: oidc_client_session
Value: s%3Aj%3A%7B%22cookie...
Domain: localhost
Path: /
Expires: Session (or specific date if maxAge set)
HttpOnly: ✓ (can't access via JS)
Secure: ✗ (because we're on HTTP)
SameSite: Lax
```

The cookie is the "ticket" that lets the browser prove it has an active session with the server, enabling the entire OAuth flow and maintaining authentication state.

## Session Secret Explained

### What is the Session Secret?

The `secret` in the session configuration is used to **cryptographically sign and verify session cookies** to prevent tampering:

```javascript
app.use(session({
  secret: 'some-random-secret-change-in-production',  // This secret!
  // ...
}));
```

### How Cookie Signing Works

```mermaid
graph TD
    A[Server Creates Session] -->|1. Generate session ID| B[Session ID: abc123]
    B -->|2. Sign with secret| C[Signature: HMAC-SHA256<br/>session_id + secret]
    C -->|3. Combine| D[Cookie: s:abc123.signature]
    D -->|4. Send to browser| E[Browser stores cookie]
    
    E -->|5. Browser sends cookie back| F[Server receives cookie]
    F -->|6. Extract session ID| G[Get: abc123]
    G -->|7. Re-sign with same secret| H[Recalculate signature]
    H -->|8. Compare signatures| I{Match?}
    I -->|Yes| J[✅ Valid session]
    I -->|No| K[❌ Reject - tampered!]
```

### The Cookie Structure

When you see a session cookie in the browser, it looks like:
```
oidc_client_session=s%3Aj%3A%7B%22cookie%22%3A%7B%22originalMaxAge%22%3Anull%7D%7D.xyzabc123
```

Breaking this down:
```
s:                    // Prefix indicating "signed"
j:{"cookie":...}      // The session data (URL encoded)
.                     // Separator
xyzabc123            // The HMAC signature
```

### Why the Secret is Critical

**Without a Secret (Security Vulnerability):**
```javascript
// Attacker could create their own "admin" session
const fakeSessionData = {
  user: {
    sub: 'admin',
    email: 'attacker@evil.com',
    role: 'superadmin'
  }
};

// Without secret verification, server would accept this!
const fakeCookie = 's:' + JSON.stringify(fakeSessionData) + '.fake_signature';
```

**With a Secret (Secure):**
```javascript
// Server calculates signature using secret only it knows
const signature = crypto
  .createHmac('sha256', SECRET_KEY)
  .update(sessionData)
  .digest('base64');

// Attacker can't generate valid signature without the secret
// Any tampering invalidates the signature
```

### Secret Best Practices

❌ **BAD - Security Risks:**
```javascript
// Hardcoded - visible in source code
secret: 'keyboard cat'

// Too short - easier to brute force
secret: '123'

// Predictable - easy to guess
secret: 'myapp-secret'
```

✅ **GOOD - Secure:**
```javascript
// Environment variable + strong default
secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex')

// Result: '7f3e9b4a2c8d5e1f6a9b8c7d3e2f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f'
```

### Secret Requirements

| Requirement | Reason |
|------------|---------|
| **Long** (32+ chars) | Prevents brute force attacks |
| **Random** | Can't be guessed or predicted |
| **Secret** | Never commit to git, use env vars |
| **Consistent** | Same across server restarts or sessions break |
| **Unique per app** | Don't reuse across applications |

### What Happens if the Secret Changes?

If you change the secret while users have active sessions:
```mermaid
graph LR
    A[User has cookie<br/>signed with OLD secret] -->|Sends request| B[Server tries to verify<br/>with NEW secret]
    B -->|Signatures don't match| C[❌ Session invalid]
    C --> D[User logged out<br/>Must login again]
```

All existing sessions become invalid immediately because the server can't verify cookies signed with the old secret.

### Environment Variable Setup

For production, always use environment variables:
```bash
# .env file (never commit this!)
SESSION_SECRET=your-very-long-random-secret-here-at-least-32-chars

# Run the app
SESSION_SECRET=$(openssl rand -hex 32) node app.js
```

The session secret is essentially the "master key" that proves your server created the session cookies - without it, the entire session system and OAuth flow would be vulnerable to forgery attacks.