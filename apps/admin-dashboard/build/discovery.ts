import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

export const DEMO_URL = 'https://safetymp.github.io/FidusGate/';
export const REPOSITORY_URL = 'https://github.com/SafetyMP/FidusGate';
const demoTitle = 'FidusGate — Can we ship the scheduling fix?';
const description =
  'A customer fix is ready. A permissions file changed. Follow a release lead’s decision in this browser-only demo with synthetic data, then try the detailed review.';

/** Static, source-controlled metadata. No receipt, session, or request data is interpolated. */
export function discoveryContent(isDemo: boolean): { metadata: string; overview: string } {
  if (!isDemo) {
    return {
      metadata: `<title>FidusGate — Gateway-connected console</title>
    <meta name="description" content="Inspect gateway tool-call decisions and verify signed receipts in the FidusGate connected console." />
    <meta name="robots" content="noindex, nofollow" />`,
      overview: `<main><h1>FidusGate gateway-connected console</h1>
      <p>Inspect gateway tool-call decisions and verify signed receipts. JavaScript and a configured gateway are required.</p>
      <p><a href="${REPOSITORY_URL}/blob/main/docs/getting-started.md">Local setup guide</a></p></main>`,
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
    <meta property="og:image:alt" content="FG-1048 change-review case showing the scheduling problem and how FidusGate checks permission, signs a receipt and verifies the copy." />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${demoTitle}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${DEMO_URL}social-preview.png" />
    <meta name="twitter:image:alt" content="FG-1048 change-review case showing the scheduling problem and how FidusGate checks permission, signs a receipt and verifies the copy." />
    <script type="application/ld+json">${JSON.stringify(structuredData)}</script>`,
    overview: `<main>
      <h1>Can we ship the scheduling fix?</h1>
      <p>Dispatchers are still checking appointments by hand. Before the fix ships, Maya needs to understand a disputed change to the file that controls what a coding assistant can do.</p>
      <p><a href="${DEMO_URL}#/case">Start with Maya’s business case</a></p>
      <h2>Review what the records support</h2>
      <p>Separate the recorded request and policy decision from human approval, independent execution evidence, and the observed repository change. Prepare a handoff that names unresolved questions. Use the same workflow for the exact candidate revision with local GitHub and decision records. This read-only pilot requires JavaScript, not a gateway.</p>
      <p>The browser-only demo does not connect an agent, evaluate Cedar, or execute tools. Imported evidence stays in your browser; the review does not authenticate its sources or decide whether to release. A valid signature does not establish issuer trust or prove execution.</p>
      <p><a href="${DEMO_URL}#/release-review">Open the detailed release review</a> · <a href="${DEMO_URL}#/technical?packet=received&amp;fixture=FG-1048&amp;stage=signature">Technical evidence and signature guide</a></p>
      <h2>Run the gateway-connected console</h2>
      <p>The connected console uses gateway records and role-scoped development sessions. It includes Decisions, Policy playground, Receipt verifier, Transactions, Governance, Forensics, and Sandbox workspaces.</p>
      <ul>
        <li><a href="${REPOSITORY_URL}">Source code and project overview</a></li>
        <li><a href="${REPOSITORY_URL}/blob/main/docs/getting-started.md">Local setup guide</a></li>
        <li><a href="${REPOSITORY_URL}/blob/main/docs/README.md">Documentation</a></li>
        <li><a href="${REPOSITORY_URL}/blob/main/SECURITY.md">Security scope and vulnerability reporting</a></li>
        <li><a href="${DEMO_URL}llms.txt">Documentation index for agents</a></li>
      </ul>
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
        source: readFileSync(fileURLToPath(new URL('../../../llms.txt', import.meta.url)), 'utf8'),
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
