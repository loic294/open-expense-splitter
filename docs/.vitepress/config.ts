import { defineConfig } from "vitepress";

const standalone = process.env.DOCS_STANDALONE === "true";
const canonicalOrigin = "https://docs.openexpensesplitter.com";

export default defineConfig({
  lang: "en",
  title: "Open Expense Splitter Docs",
  description: "Help with shared expenses, and a guide to running your own app.",
  base: standalone ? "/" : "/docs/",
  outDir: standalone ? ".vitepress/dist" : "../client/public/docs",
  head: [["link", { rel: "icon", type: "image/svg+xml", href: standalone ? "/logo.svg" : "/docs/logo.svg" }]],
  sitemap: standalone ? { hostname: canonicalOrigin } : undefined,
  transformPageData(pageData) {
    pageData.frontmatter.head ??= [];
    if (pageData.relativePath === "404.md") {
      pageData.frontmatter.head.push(["meta", { name: "robots", content: "noindex" }]);
      return;
    }
    const path = pageData.relativePath.replace(/index\.md$/, "").replace(/\.md$/, ".html");
    pageData.frontmatter.head.push(["link", {
      rel: "canonical",
      href: `${canonicalOrigin}/${path}`,
    }]);
  },
  themeConfig: {
    logo: "/logo.svg",
    siteTitle: "Open Expense Splitter Docs",
    nav: [
      { text: "Help", link: "/help/getting-started", activeMatch: "/help/" },
      { text: "Development", link: "/development/", activeMatch: "/development/" },
      { text: "Contact", link: "/help/contact" },
      { text: "Website", link: "https://openexpensesplitter.com" },
      { text: "Open the app", link: "https://app.openexpensesplitter.com" },
    ],
    sidebar: {
      "/help/": [
        { text: "Start here", items: [
          { text: "Getting started", link: "/help/getting-started" },
          { text: "Groups & invitations", link: "/help/groups" },
        ] },
        { text: "Your expenses", items: [
          { text: "Add & edit expenses", link: "/help/expenses" },
          { text: "Choose who shares a cost", link: "/help/splitting" },
          { text: "Balances & reimbursements", link: "/help/balances" },
          { text: "Currencies", link: "/help/currencies" },
          { text: "Categories, tags & bulk changes", link: "/help/organizing" },
          { text: "Import a CSV file", link: "/help/csv-import" },
          { text: "Report insights", link: "/help/reports" },
        ] },
        { text: "Make it yours", items: [
          { text: "Profile, contacts & appearance", link: "/help/profile" },
          { text: "Install & work offline", link: "/help/offline" },
          { text: "Security & your data", link: "/help/security" },
          { text: "Support & troubleshooting", link: "/help/support" },
          { text: "Contact support", link: "/help/contact" },
        ] },
      ],
      "/development/": [
        { text: "Development", items: [
          { text: "Overview", link: "/development/" },
          { text: "Work locally", link: "/development/local" },
          { text: "Set up sign-in", link: "/development/auth0" },
        ] },
        { text: "Deployment options", items: [
          { text: "Cloudflare", link: "/development/deploy-cloudflare" },
          { text: "Docker from source", link: "/development/deploy-docker" },
          { text: "Published Docker images", link: "/development/deploy-images" },
          { text: "Node.js without Docker", link: "/development/deploy-node" },
        ] },
        { text: "AI assistants & documentation", items: [
          { text: "Set up MCP", link: "/development/mcp" },
          { text: "Connect an AI assistant", link: "/development/mcp-clients" },
          { text: "Appearance & analytics", link: "/development/appearance-analytics" },
          { text: "Update these docs", link: "/development/documentation" },
        ] },
      ],
    },
    search: { provider: "local" },
    outline: [2, 3],
    socialLinks: [{ icon: "github", link: "https://github.com/loic294/open-expense-splitter" }],
    footer: {
      message: "Screenshots use fictional sample expenses. No real account data is shown.",
      copyright: "Open Expense Splitter · CC BY-NC 4.0",
    },
  },
});
