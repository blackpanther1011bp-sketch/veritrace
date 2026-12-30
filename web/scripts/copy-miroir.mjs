// Copie dans le site publié (dist/miroir) les moteurs du miroir : détourage de la personne et suivi des mains
// (MediaPipe, licence Apache 2.0). Servis par notre domaine : aucun service extérieur ne voit le visiteur.
// Seule la version SIMD est copiée : tous les navigateurs depuis 2021-2023 la lisent.
import { copyFileSync, createReadStream, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const FICHIERS = {
  mains: ["hands", ["hands.js", "hands.binarypb", "hand_landmark_full.tflite", "hand_landmark_lite.tflite", "hands_solution_packed_assets.data", "hands_solution_packed_assets_loader.js", "hands_solution_simd_wasm_bin.js", "hands_solution_simd_wasm_bin.wasm", "hands_solution_simd_wasm_bin.data"]],
  personne: ["selfie_segmentation", ["selfie_segmentation.js", "selfie_segmentation.binarypb", "selfie_segmentation_landscape.tflite", "selfie_segmentation_solution_simd_wasm_bin.js", "selfie_segmentation_solution_simd_wasm_bin.wasm", "selfie_segmentation_solution_simd_wasm_bin.data"]],
};

/** Plugin Vite : copie à la compilation, et sert les mêmes fichiers pendant le développement. */
export function copieMiroir() {
  let root = process.cwd();
  let outDir = resolve(root, "dist");
  const source = (dossier, f) => resolve(root, "node_modules/@mediapipe", FICHIERS[dossier][0], f);
  return {
    name: "copie-miroir",
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/miroir\/(mains|personne)\/([\w.]+)$/.exec(req.url ?? "");
        if (!m || !FICHIERS[m[1]][1].includes(m[2]) || !existsSync(source(m[1], m[2]))) return next();
        res.setHeader("Content-Type", m[2].endsWith(".js") ? "text/javascript" : m[2].endsWith(".wasm") ? "application/wasm" : "application/octet-stream");
        createReadStream(source(m[1], m[2])).pipe(res);
      });
    },
    closeBundle() {
      for (const dossier of Object.keys(FICHIERS)) {
        const vers = resolve(outDir, "miroir", dossier);
        mkdirSync(vers, { recursive: true });
        for (const f of FICHIERS[dossier][1]) copyFileSync(source(dossier, f), resolve(vers, f));
      }
    },
  };
}
