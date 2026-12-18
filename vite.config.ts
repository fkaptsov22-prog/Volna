import { defineConfig } from "vite";

function listenPort(fallback: number) {
  const value = Number(process.env.PORT);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

const host = "0.0.0.0";

export default defineConfig({
  base: "./",
  server: { host, port: listenPort(5173) },
  preview: { host, port: listenPort(4173), strictPort: true },
  build: { target: "es2020", sourcemap: false },
});
