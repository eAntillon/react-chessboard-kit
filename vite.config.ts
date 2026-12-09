import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import dts from "vite-plugin-dts";

// `vite` / `vite build`          -> demo app (src/), deployed to Netlify from demo-dist/
// `vite build --mode lib`        -> the npm package (lib/), written to dist/
export default defineConfig(({ mode }) => {
  const isLib = mode === "lib";
  return {
    plugins: [
      react(),
      ...(isLib
        ? [
            dts({
              tsconfigPath: "./tsconfig-build.json",
              rollupTypes: true,
            }),
          ]
        : []),
    ],
    build: isLib
      ? {
          lib: {
            entry: fileURLToPath(new URL("./lib/index.ts", import.meta.url)),
            formats: ["es", "cjs"],
            fileName: (format) => (format === "es" ? "index.js" : "index.cjs"),
            cssFileName: "style",
          },
          rollupOptions: {
            // Never bundle React: it must come from the host app.
            external: [/^react($|\/)/, /^react-dom($|\/)/],
            // Components use hooks: mark the bundle as client code for React Server Components (Next.js App Router).
            output: { banner: '"use client";' },
          },
          sourcemap: false,
          emptyOutDir: true,
          copyPublicDir: false,
        }
      : {
          outDir: "demo-dist",
        },
    test: {
      environment: "node",
      include: ["lib/**/*.test.{ts,tsx}"],
    },
  };
});
