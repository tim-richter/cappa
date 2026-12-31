import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://tim-richter.github.io",
  base: "/cappa",
  integrations: [
    starlight({
      title: "Cappa",
      description:
        "Learn how to capture, review, and approve visual regressions with Cappa.",
      editLink: {
        baseUrl: "https://github.com/tim-richter/cappa/edit/main/apps/docs",
      },
      sidebar: [
        {
          label: "Overview",
          items: [
            { label: "Introduction", link: "/" },
            { label: "Quickstart", link: "/quickstart" },
            { label: "Upgrading to 1.0", link: "/upgrading" },
          ],
        },
        {
          label: "Guides",
          items: [
            { label: "CLI", link: "/cli" },
            { label: "Interactive UI", link: "/interactive-ui" },
            { label: "Remote capture", link: "/remote-capture" },
            { label: "Agent review", link: "/agent-review" },
            { label: "Configuration", link: "/configuration" },
          ],
        },
        {
          label: "Plugins",
          items: [
            { label: "Pages", link: "/pages" },
            { label: "Storybook", link: "/storybook" },
            { label: "Custom Plugins", link: "/custom-plugins" },
          ],
        },
      ],
      social: [
        {
          label: "GitHub",
          icon: "github",
          href: "https://github.com/tim-richter/cappa",
        },
      ],
    }),
  ],
});
