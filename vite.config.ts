// The development server passes /live on to replay/live.py, which tells what a line on this computer does now.
// The published page is built without that part.

import { defineConfig } from "vite";

export default defineConfig({ server: { proxy: { "/live/": `http://127.0.0.1:${process.env.LIVE_PORT ?? 5180}` } } });
