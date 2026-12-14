import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

export const DEMO_URL = 'https://safetymp.github.io/FidusGate/';
export const REPOSITORY_URL = 'https://github.com/SafetyMP/FidusGate';
const demoTitle = 'FidusGate — Who sets the AI’s limits?';
const description =
  'Can Maya keep a scheduling fix moving without giving an AI assistant more power? Check the team’s claim in this browser-only case with synthetic data.';

/** Static, source-controlled metadata. No receipt, session, or request data is interpolated. */
export function discoveryContent(isDemo: boolean): { metadata: string; overview: string } {
  if (!isDemo) {
    return {
      metadata: `<title>FidusGate — Gateway-connected console</title>
    <meta name="description" content="Inspect gateway tool-call decisions and verify signed receipts in the FidusGate connected console." />
    <meta name="robots" content="noindex, nofollow" />`,
      overview: `<main><h1>FidusGate gateway-connected console</h1>
      <p>Inspect gateway tool-call decisions and verify signed receipts. JavaScript and a configured gateway are required.</p>
      <p><a href="${REPOSITORY_URL}/blob/main/docs/guides/getting-started.md">Local setup guide</a></p></main>`,
    };
  }

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': DEMO_URL,
    url: DEMO_URL,
    name: demoTitle,
    description,
    inLanguage: 'en',
    about: {
      '@type': 'SoftwareSourceCode',
      name: 'FidusGate',
      codeRepository: REPOSITORY_URL,
      url: REPOSITORY_URL,
      license: 'https://www.apache.org/licenses/LICENSE-2.0',
      programmingLanguage: ['TypeScript', 'Rust'],
      description:
        'Read-only protected-change review pilot with a separate reference MCP gateway and connected console. Not a production-hardened security product.',
    },
  };

  return {
    metadata: `<title>${demoTitle}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${DEMO_URL}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="FidusGate" />
    <meta property="og:title" content="${demoTitle}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${DEMO_URL}" />
    <meta property="og:image" content="${DEMO_URL}social-preview.png" />
    <meta property="og:image:width" content="1440" />
    <meta property="og:image:height" content="900" />
    <meta property="og:image:alt" content="Harbor Dispatch map and release decision for a scheduling fix bundled with a permissions change." />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${demoTitle}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${DEMO_URL}social-preview.png" />
    <meta name="twitter:image:alt" content="Harbor Dispatch map and release decision for a scheduling fix bundled with a permissions change." />
    <script type="application/ld+json">${JSON.stringify(structuredData)}</script>`,
    overview: `<main>
      <h1>Who sets the AI’s limits?</h1>
      <p>In this fictional case, two crews are heading to one customer. Tonight’s update could prevent double bookings. It also changes the rules for an AI assistant that drafts software changes.</p>
      <p><a href="${DEMO_URL}#/case">Take Maya’s seat</a></p>
      <p>Maya can trust the team, hold the update or ask for a separate decision on the fix. See when waiting delays useful work and who investigates if the records disagree.</p>
      <details>
        <summary>Technical review and developer resources</summary>
        <h2>Review what the records support</h2>
        <p>Separate the recorded request and policy decision from human approval, independent execution evidence, and the observed repository change. Prepare a handoff that names unresolved questions. Use the same workflow for the exact candidate revision with local GitHub and decision records. This read-only pilot requires JavaScript, not a gateway.</p>
        <p>The browser-only demo does not connect an agent, evaluate Cedar, or execute tools. Imported evidence stays in your browser; the review does not authenticate its sources or decide whether to release. A valid signature does not establish issuer trust or prove execution.</p>
        <p><a href="${REPOSITORY_URL}/blob/main/docs/guides/protected-change-review.md">Technical documentation</a></p>
        <h2>Run the gateway-connected console</h2>
        <p>The connected console uses gateway records and role-scoped development sessions. It includes Decisions, Policy playground, Receipt verifier, Transactions, Governance, Forensics, and Sandbox workspaces.</p>
        <ul>
          <li><a href="${REPOSITORY_URL}">Source code and project overview</a></li>
          <li><a href="${REPOSITORY_URL}/blob/main/docs/guides/getting-started.md">Local setup guide</a></li>
          <li><a href="${REPOSITORY_URL}/blob/main/docs/README.md">Documentation</a></li>
          <li><a href="${REPOSITORY_URL}/blob/main/.github/SECURITY.md">Security scope and vulnerability reporting</a></li>
          <li><a href="${DEMO_URL}llms.txt">Documentation index for agents</a></li>
        </ul>
      </details>
    </main>`,
  };
}

export function transformDiscoveryHtml(html: string, isDemo: boolean): string {
  const { metadata, overview } = discoveryContent(isDemo);
  return html
    .replace(
      /<!-- fidusgate:metadata:start -->[\s\S]*?<!-- fidusgate:metadata:end -->/,
      () => metadata,
    )
    .replace('<!-- fidusgate:overview -->', () => overview);
}

export function discoveryPlugin(): Plugin {
  let isDemo = false;
  return {
    name: 'fidusgate-discovery',
    configResolved(config) {
      // Use Vite's resolved environment, exactly as the application entry point does.
      isDemo = config.env.VITE_FIDUSGATE_DEMO === 'true';
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return transformDiscoveryHtml(html, isDemo);
      },
    },
    generateBundle() {
      if (!isDemo) return;
      this.emitFile({
        type: 'asset',
        fileName: 'llms.txt',
        source: readFileSync(
          fileURLToPath(new URL('../../../docs/llms.txt', import.meta.url)),
          'utf8',
        ),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'social-preview.png',
        source: readFileSync(
          fileURLToPath(new URL('../../../docs/assets/fg1048-case.png', import.meta.url)),
        ),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${DEMO_URL}</loc></url></urlset>\n`,
      });
      // A project-site /FidusGate/robots.txt cannot control the origin's crawlers.
      // Deliberately omit it; the page-level robots metadata applies to this page.
    },
  };
}
