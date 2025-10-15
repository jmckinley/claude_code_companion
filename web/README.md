# Claude Code Companion - Web PWA

Progressive Web App for accessing Claude Code sessions from any device.

## Features

- **Supabase Authentication**: Email/password, magic links, OAuth (Google, GitHub, Apple), MFA
- **Terminal UI**: xterm.js with WebGL acceleration
- **Real-time Sessions**: WebSocket connection to relay
- **Cost Tracking**: Live cost display per session
- **File Upload**: Drag-and-drop file uploads
- **PWA**: Installable, works offline, push notifications
- **Mobile-First**: Responsive design, touch-optimized

## Development

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Open http://localhost:5173
```

## Environment Setup

```bash
cp .env.example .env.local

# Edit .env.local with your values
```

Required environment variables:
- `VITE_SUPABASE_URL` - Supabase project URL
- `VITE_SUPABASE_ANON_KEY` - Supabase anon/public key
- `VITE_RELAY_URL` - Relay WebSocket URL
- `VITE_API_URL` - Relay HTTP API URL

## Building

```bash
# Build for production
npm run build

# Preview build
npm run preview
```

## Testing

```bash
# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# E2E tests (Playwright)
npm run test:e2e
```

## Project Structure

```
src/
├── components/          # React components
│   ├── auth/           # Auth-related components
│   └── terminal/       # Terminal components
├── hooks/              # React hooks
│   ├── useAuth.tsx     # Authentication hook
│   └── useWebSocket.ts # WebSocket hook
├── lib/                # Utilities
│   └── supabase.ts     # Supabase client
├── pages/              # Page components
│   ├── LoginPage.tsx
│   ├── DashboardPage.tsx
│   ├── SessionPage.tsx
│   ├── PairDevicePage.tsx
│   └── BillingPage.tsx
├── services/           # API services
│   └── api.ts          # Relay API client
├── App.tsx             # Main app with routing
└── main.tsx            # Entry point
```

## Routing

- `/` - Redirects to dashboard or login
- `/login` - Login page
- `/signup` - Sign up page
- `/auth/callback` - OAuth callback handler
- `/dashboard` - User dashboard
- `/session/:id` - Live terminal session
- `/pair` - Device pairing
- `/billing` - Billing & subscription

## Authentication

### Supabase Setup

1. Create project: https://supabase.com/dashboard
2. Enable auth providers: Authentication → Providers
3. Set redirect URLs:
   - Development: `http://localhost:5173/auth/callback`
   - Production: `https://app.claudecompanion.com/auth/callback`

### Supported Auth Methods

- **Email/Password**: Traditional sign-in
- **Magic Links**: Passwordless email links
- **Google OAuth**: Sign in with Google
- **GitHub OAuth**: Sign in with GitHub
- **Apple OAuth**: Sign in with Apple ID
- **MFA**: TOTP (time-based one-time passwords)

## Terminal Component

Uses xterm.js with:
- WebGL renderer for performance
- Fit addon for responsive sizing
- Web Links addon for clickable URLs
- Custom theme matching VS Code
- Bidirectional WebSocket communication

## PWA Features

### Installable

Users can install the app:
- Chrome: "Install app" banner
- Safari iOS: "Add to Home Screen"
- Edge: "App available" notification

### Offline Support

- Service worker caches static assets
- Graceful offline mode
- Queue commands for later sync

### Push Notifications

- Smart alerts (questions, errors, completions)
- Cost threshold alerts
- Session completion notifications

## Deployment

### Cloudflare Pages

```bash
# Build and deploy
npm run build
npx wrangler pages deploy dist

# Or connect GitHub repository for auto-deploy
```

### Custom Domain

1. Add domain in Cloudflare Pages
2. Update Supabase redirect URLs
3. Update CORS settings in relay

## Performance

- **Bundle Size**: <500KB gzipped
- **TTI (Time to Interactive)**: <3s on 3G
- **First Paint**: <1s
- **WebSocket Latency**: <300ms (WAN)

## Accessibility

- WCAG 2.1 AA compliant
- Keyboard navigation
- Screen reader support
- High contrast mode
- Focus indicators

## Browser Support

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+
- Mobile: iOS 14+, Android 8+

## Troubleshooting

### Connection Issues

```bash
# Check relay is accessible
curl https://relay.claudecompanion.com/health

# Check WebSocket
websocat wss://relay.claudecompanion.com/ws
```

### Auth Issues

- Clear browser storage: `localStorage.clear()`
- Check Supabase project status
- Verify redirect URLs match exactly
- Check for CORS errors in console

### Terminal Issues

- Ensure xterm.js CSS is loaded
- Check WebSocket connection
- Verify terminal ref is attached
- Try different browser

## License

See [LICENSE](../LICENSE)
