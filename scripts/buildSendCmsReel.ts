import "dotenv/config";
import path from "path";
import { generatePromoReel } from "../server/videoRenderer.ts";

async function main() {
  const outDir = path.resolve(process.cwd(), "public/sendcms");
  const beats = await generatePromoReel(
    {
      repoUrl: "https://github.com/DashingMZA/sendcms",
      commentWord: "FORMS",
      voiceName: "Charon",
    },
    outDir,
    (stage, pct) => {
      console.log(`[${pct}%] ${stage}`);
    }
  );
  console.log("Generated SendCMS reel:", {
    repo: beats.repo,
    duration: beats.duration,
    chunks: beats.chunks.length,
    pill_swap_t: beats.pill_swap_t,
    scroll_px_per_s: beats.scroll_px_per_s,
  });
}

main().catch((err) => {
  console.error("Failed to generate SendCMS reel:", err);
  process.exit(1);
});
