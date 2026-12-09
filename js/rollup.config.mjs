import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import terser from "@rollup/plugin-terser";

function makeConfig(file, outDir) {
  return {
    input: "src/lightener-curve-card.ts",
    output: {
      file,
      format: "es",
      // Home Assistant imports extra modules alongside its app, which may
      // replace the custom-element registry and HTMLElement during startup.
      // Wait before evaluating the whole bundle, including Lit (pinned by
      // toolbar-containment.spec.ts "the dashboard bundle waits for the Home
      // Assistant shell on an early import"). The polyfill also registers a
      // stand-in for the shell on the original registry.
      // The wait has no timeout on purpose: registering before the shell is
      // the failure it prevents, and a shell that never defines itself has no
      // dashboard to show the card in.
      intro: `
        if (document.querySelector("home-assistant") && !customElements.get("home-assistant")) {
          await customElements.whenDefined("home-assistant");
        }
      `,
    },
    plugins: [
      resolve(),
      typescript({
        compilerOptions: {
          outDir,
        },
      }),
      terser({
        format: {
          comments: false,
        },
      }),
    ],
  };
}

export default [
  makeConfig(
    "../custom_components/lightener_studio/frontend/lightener-curve-card.js",
    "../custom_components/lightener_studio/frontend"
  ),
  makeConfig("../docs/lightener-curve-card.js", "../docs"),
];
