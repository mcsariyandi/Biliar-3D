// Salin hasil build (satu file) ke: index.html di akar (siap main / GitHub Pages / AppMint)
// dan ke aset Android (dipakai GitHub Action untuk membangun APK).
import { copyFileSync, mkdirSync, existsSync, renameSync } from "node:fs";
const out = "dist/dev.html";
if (!existsSync(out)) throw new Error("build tidak menghasilkan " + out);
renameSync(out, "dist/index.html");
copyFileSync("dist/index.html", "index.html");
mkdirSync("android/app/src/main/assets/www", { recursive: true });
copyFileSync("dist/index.html", "android/app/src/main/assets/www/index.html");
console.log("✓ index.html & android/app/src/main/assets/www/index.html diperbarui");
